-- Real roles and RPCs, no mail. Leave the database untouched.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  owner_admin uuid := gen_random_uuid();
  reader uuid := gen_random_uuid();
  pilot uuid := gen_random_uuid();
  second uuid := gen_random_uuid();
  plane uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  foreign_account uuid := gen_random_uuid();
  day0 date := (now() at time zone 'UTC')::date;
  activity jsonb := jsonb_build_object('aircraft_type','A320','source','internal','flown',day0,
    'takeoff_day',1,'takeoff_night',0,'landing_day',1,'landing_night',1);
  route text;
  rev uuid;
  rows jsonb;
  report jsonb;
  entry jsonb;
  other_owner uuid := gen_random_uuid();
  trip jsonb := jsonb_build_object('kind','Flight','details',jsonb_build_object('trip','One way',
    'crew',array[pilot,second],'pic',pilot,'sic',second,'legs',
    '[{"from":{"id":3622},"to":{"id":3685},"date":"2026-12-28","time":"12:00","reference":"Departure",
      "passengers":[{"email":"qa@example.com","first":"Test","middle":"","last":"Passenger","phone":"","birth":"","documents":[]}],"requirements":[]}]'::jsonb));
  event uuid;
begin
  insert into public.accounts(id,account_name) values(tenant,'Logbook QA'),(foreign_account,'Other');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Currency owner');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[admin,owner_admin,reader,pilot,second,outsider]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values
    (admin,'account',tenant,null),(owner_admin,'aircraft_owner',tenant,owner),(reader,'account',tenant,null),
    (pilot,'account',tenant,null),(second,'aircraft_owner',tenant,owner),(outsider,'account',foreign_account,null);
  insert into public.user_roles(user_id,role_code) values(admin,'admin'),(owner_admin,'superadmin'),(reader,'financial'),
    (pilot,'pilot'),(second,'pilot'),(outsider,'superadmin');
  insert into public.aircraft(id,aircraft_type,registration,aircraft_owner_id,account_id,created_by,
    fuel_unit,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,maintenance_logbook_starting_number)
    values(plane,'A320','QA-JET11',owner,tenant,admin,'LB','qa@example.com','QA',true,'LOG',12,'M',5);
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(pilot,'A320'),(second,'A320');
  insert into private.pilot_aircraft(user_id,aircraft_id) values(pilot,plane),(second,plane);
  update public.users set full_name='Test Pilot' where id=pilot;
  update public.users set full_name='Test Copilot' where id=second;
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(other_owner,tenant,'Other owner');
  insert into public.account_settings(account_id,logbook_logo_source,dispatch_service,aircraft_management_company,charter,
    invoices,passengers_logbook,separate_day_night,landing_window_days,total_landings,sic_landing_currency,can_act_as_pilot_flying)
    values(tenant,'account','nothing',false,false,false,false,false,90,3,true,false);
  trip := jsonb_set(trip,'{details,legs,0,date}',to_jsonb(day0));
  activity := activity || jsonb_build_object('member',pilot);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  if public.aircraft_logbooks_list()<>'[]' then raise exception 'Expected empty logbook'; end if;
  event := public.change_schedule(plane,null,null,trip,false);
  rows := public.aircraft_logbooks_list();
  entry := rows->0;
  rev := (entry->>'revision')::uuid;
  route := entry->>'route_key';
  if jsonb_array_length(rows)<>1 or entry->>'member' is not null or not (entry->'pilots' ? pilot::text)
    or public.manage_pilot_activity(pilot,'list')<>'[]' then raise exception 'Pending entry %',rows; end if;
  begin
    perform from private.aircraft_logbooks;
    raise exception 'Direct read allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'create',activity||jsonb_build_object('member',reader));
    raise exception 'Non-crew assignment';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.aircraft_logbooks_list()<>'[]' then raise exception 'Tenant leak'; end if;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'create',activity);
    raise exception 'Cross-tenant write';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',reader::text,true);
  begin
    perform public.change_aircraft_logbook(event,route,rev,'create',activity);
    raise exception 'Reader write';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',owner_admin::text,true);
  if not (public.aircraft_logbooks_list()->0->'pilots' ? second::text) then raise exception 'Owner pilot unavailable'; end if;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'create',activity);
    raise exception 'Owner credited account pilot outside directory';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform public.change_aircraft_logbook(event,route,rev,'create',activity||jsonb_build_object('flown',day0+1));
    raise exception 'Future counts';
  exception when check_violation then null; end;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'create',activity||'{"landing_night":0,"landing_day":0}');
    raise exception 'No landing';
  exception when check_violation then null; end;
  rows := public.manage_pilot_activity(pilot,'create',null,null,activity);
  begin
    perform public.change_aircraft_logbook(event,route,rev,'create',activity);
    raise exception 'Double counted manual activity';
  exception when exclusion_violation then null; end;
  perform public.manage_pilot_activity(pilot,'delete',(rows->0->>'id')::uuid,(rows->0->>'revision')::uuid);
  perform public.manage_pilot_activity(pilot,'create',null,null,activity||'{"source":"external","landing_day":0}');
  perform public.change_aircraft_logbook(event,route,rev,'create',activity);
  begin
    perform public.change_aircraft_logbook(event,route,rev,'create',activity);
    raise exception 'Duplicate leg';
  exception when unique_violation then null; end;
  begin
    perform public.manage_pilot_activity(pilot,'create',null,null,activity);
    raise exception 'Reverse overlap';
  exception when exclusion_violation then null; end;
  rows := public.manage_pilot_activity(pilot,'list');
  if jsonb_array_length(rows)<>2 or not rows @> '[{"source":"logbook","registration":"QA-JET11"}]'
    then raise exception 'History missing %',rows; end if;
  select value into entry from jsonb_array_elements(rows) where value->>'source'='logbook';
  begin
    perform public.manage_pilot_activity(pilot,'delete',(entry->>'id')::uuid,(entry->>'revision')::uuid);
    raise exception 'Manual delete bypass';
  exception when serialization_failure then null; end;
  report := public.landing_currency(plane,array[pilot,second],array[day0+1]);
  if not report->'checks' @> jsonb_build_array(
    jsonb_build_object('pilot',pilot,'counts','{"total":3,"landing_night":2,"takeoff_day":2}'::jsonb),
    jsonb_build_object('pilot',second,'history',false)) then raise exception 'Wrong credits %',report; end if;
  entry := public.aircraft_logbooks_list()->0;
  perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'edit',
    activity||jsonb_build_object('member',second,'flown',day0-1,'landing_night',4));
  begin
    perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'delete',null);
    raise exception 'Stale deletion';
  exception when serialization_failure then null; end;
  report := public.landing_currency(plane,array[pilot,second],array[day0+1]);
  if not report->'checks' @> jsonb_build_array(
    jsonb_build_object('pilot',pilot,'counts','{"total":1}'::jsonb),
    jsonb_build_object('pilot',second,'counts','{"total":5}'::jsonb)) then raise exception 'Wrong edit %',report; end if;
  perform public.change_schedule(plane,event,rev,null,false);
  entry := public.aircraft_logbooks_list()->0;
  if entry->>'flown' is distinct from (day0-1)::text then raise exception 'Schedule changed history'; end if;
  reset role;
  update public.users set aircraft_owner_id=other_owner where id=owner_admin;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_admin::text,true);
  if public.aircraft_logbooks_list()<>'[]' then raise exception 'Owner leak'; end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'delete',null);
  if public.aircraft_logbooks_list()<>'[]' or public.manage_pilot_activity(second,'list')<>'[]'
    or jsonb_array_length(public.manage_pilot_activity(pilot,'list'))<>1 then raise exception 'Wrong deletion'; end if;
  -- Two occurrences of one route must be independently creditable for the same day.
  trip := jsonb_set(jsonb_set(trip,'{details,trip}','"Multi-leg"'),'{details,legs}',
    (trip#>'{details,legs}') || jsonb_build_array((trip#>'{details,legs,0}')||'{"time":"15:00"}'));
  event := public.change_schedule(plane,null,null,trip,false);
  rows := public.aircraft_logbooks_list();
  if jsonb_array_length(rows)<>2 or rows->0->>'route_key'=rows->1->>'route_key' then raise exception 'Leg identity'; end if;
  for entry in select value from jsonb_array_elements(rows) loop
    perform public.change_aircraft_logbook(event,entry->>'route_key',(entry->>'revision')::uuid,'create',activity);
  end loop;
  report := public.landing_currency(plane,array[pilot],array[day0+1]);
  if report#>>'{checks,0,counts,total}' is distinct from '5' then raise exception 'Multiple legs %',report; end if;
  reset role;
  insert into public.user_roles(user_id,role_code) values(reader,'dispatcher');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',reader::text,true);
  begin
    perform public.aircraft_logbooks_list();
    raise exception 'Dispatcher read';
  exception when insufficient_privilege then null; end;
  reset role;
end;
$$;
rollback;
