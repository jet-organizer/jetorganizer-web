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
  activity jsonb := jsonb_build_object('aircraft_type','A320','source','internal','flown',day0-89,
    'takeoff_day',1,'takeoff_night',0,'landing_day',1,'landing_night',1);
  rows jsonb;
  report jsonb;
  entry jsonb;
  invalid jsonb;
  trip jsonb := jsonb_build_object('kind','Flight','details',jsonb_build_object('trip','One way',
    'crew',array[pilot,second],'pic',pilot,'sic',second,'legs',
    '[{"from":{"id":3622},"to":{"id":3685},"date":"2026-12-28","time":"12:00","reference":"Departure",
      "passengers":[{"email":"qa@example.com","first":"Test","middle":"","last":"Passenger","phone":"","birth":"","documents":[]}],"requirements":[]}]'::jsonb));
  event uuid;
begin
  insert into public.accounts(id,account_name) values(tenant,'Currency test'),(foreign_account,'Other');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Currency owner');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[admin,owner_admin,reader,pilot,second,outsider]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values
    (admin,'account',tenant,null),(owner_admin,'aircraft_owner',tenant,owner),(reader,'account',tenant,null),
    (pilot,'account',tenant,null),(second,'aircraft_owner',tenant,owner),(outsider,'account',foreign_account,null);
  insert into public.user_roles(user_id,role_code) values(admin,'admin'),(owner_admin,'superadmin'),(reader,'financial'),
    (pilot,'pilot'),(second,'pilot'),(outsider,'superadmin');
  insert into public.aircraft(id,aircraft_type,registration,aircraft_owner_id,account_id,created_by,
    fuel_unit,maintenance_email,maintenance_contract,uses_aircraft_logbook)
    values(plane,'A320','QA-10',owner,tenant,admin,'LB','qa@example.com','QA',false);
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(pilot,'A320'),(second,'A320');
  insert into private.pilot_aircraft(user_id,aircraft_id) values(pilot,plane),(second,plane);
  set local role authenticated;
  foreach event in array array[owner_admin,reader,outsider,pilot] loop
    perform set_config('request.jwt.claim.sub',event::text,true);
    begin
      perform public.manage_pilot_activity(pilot,'list');
      raise exception 'Unauthorized activity read';
    exception when insufficient_privilege then null; end;
    begin
      perform public.manage_pilot_activity(pilot,'create',null,null,activity);
      raise exception 'Unauthorized activity write';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.landing_currency(plane,array[pilot],array[day0]);
    raise exception 'Cross-account report';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform from private.pilot_activity;
    raise exception 'Direct activity read';
  exception when insufficient_privilege then null; end;
  if public.landing_currency(plane,array[pilot],array[day0])->>'configured'<>'false' then raise exception 'Missing controls'; end if;
  foreach invalid in array array[jsonb_build_object('flown',day0+1),'{"landing_day":-1}'::jsonb,
    '{"landing_day":1.5}'::jsonb,'{"landing_day":0,"landing_night":0,"takeoff_day":0}'::jsonb,
    '{"source":"scheduled"}'::jsonb,'{"aircraft_type":"ZZZZ"}'::jsonb] loop
    begin
      perform public.manage_pilot_activity(pilot,'create',null,null,activity||invalid);
      raise exception 'Invalid activity accepted';
    exception when check_violation or foreign_key_violation then null; end;
  end loop;
  rows := public.manage_pilot_activity(pilot,'create',null,null,activity);
  entry := rows->0;
  begin
    perform public.manage_pilot_activity(pilot,'create',null,null,activity);
    raise exception 'Duplicate daily totals';
  exception when unique_violation then null; end;
  perform public.manage_pilot_activity(pilot,'edit',(entry->>'id')::uuid,(entry->>'revision')::uuid,
    activity||'{"takeoff_day":2}');
  begin
    perform public.manage_pilot_activity(pilot,'delete',(entry->>'id')::uuid,(entry->>'revision')::uuid);
    raise exception 'Stale deletion';
  exception when serialization_failure then null; end;
  perform public.manage_pilot_activity(pilot,'create',null,null,activity||'{"source":"external","landing_night":0}');
  perform public.manage_pilot_activity(pilot,'create',null,null,activity||'{"aircraft_type":"AT45","landing_day":50}');
  perform public.manage_pilot_activity(pilot,'create',null,null,activity||jsonb_build_object('flown',day0-90,'landing_day',50));
  perform public.manage_pilot_activity(pilot,'create',null,null,activity||jsonb_build_object('flown',day0,'landing_day',5));
  reset role;
  insert into public.account_settings(account_id,logbook_logo_source,dispatch_service,aircraft_management_company,charter,
    invoices,passengers_logbook,separate_day_night,landing_window_days,total_landings,sic_landing_currency,can_act_as_pilot_flying)
    values(tenant,'account','nothing',false,false,false,false,false,90,9,true,false);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_admin::text,true);
  report := public.landing_currency(plane,array[pilot,second],array[day0+1,day0+2]);
  if not (report @> jsonb_build_object('requireSic',true,'window',90,'minimums',jsonb_build_object('total',9),
    'checks',jsonb_build_array(
      jsonb_build_object('pilot',pilot,'day',day0+1,'counts',jsonb_build_object('total',9,'takeoff_day',4,'landing_night',2)),
      jsonb_build_object('pilot',pilot,'day',day0+2,'counts',jsonb_build_object('total',6)),
      jsonb_build_object('pilot',second,'day',day0+1,'history',false,'counts',jsonb_build_object('total',0)))))
    then raise exception 'Wrong per-leg totals %',report; end if;
  report := public.landing_currency(plane,array[pilot],array[day0-89]);
  if report#>>'{checks,0,counts,total}' is distinct from '51' then raise exception 'Same day was counted'; end if;
  reset role;
  update public.account_settings set separate_day_night=true,total_landings=null,takeoff_day=3,landing_night=4,
    sic_landing_currency=false where account_id=tenant;
  set local role authenticated;
  report := public.landing_currency(plane,array[pilot],array[day0+1]);
  if not report @> '{"requireSic":false,"minimums":{"takeoff_day":3,"landing_night":4,"takeoff_night":null}}'
    then raise exception 'Split controls'; end if;
  begin
    perform public.change_schedule(plane,null,null,jsonb_set(trip,'{details,sic}',to_jsonb(pilot)),false);
    raise exception 'Duplicate PIC/SIC accepted';
  exception when check_violation then null; end;
  begin
    perform public.change_schedule(plane,null,null,jsonb_set(trip,'{details,crew}',jsonb_build_array(second)),false);
    raise exception 'Non-crew PIC accepted';
  exception when check_violation then null; end;
  -- A shortfall or missing history is advisory, including on passenger trips.
  event := public.change_schedule(plane,null,null,trip,false);
  entry := public.read_schedule(null,event)->0;
  if entry#>>'{details,pic}' is distinct from pilot::text or entry#>>'{details,sic}' is distinct from second::text
    then raise exception 'Positions not saved'; end if;
  reset role;
  delete from private.pilot_aircraft where user_id=pilot;
  set local role authenticated;
  perform public.change_schedule(plane,event,(entry->>'revision')::uuid,trip,false);
  begin
    perform public.landing_currency(plane,array[pilot],array[day0]);
    raise exception 'Revoked pilot report exposed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  rows := public.manage_pilot_activity(pilot,'list');
  if jsonb_array_length(rows)<>5 then raise exception 'History mismatch'; end if;
  entry := rows->0;
  rows := public.manage_pilot_activity(pilot,'delete',(entry->>'id')::uuid,(entry->>'revision')::uuid);
  if jsonb_array_length(rows)<>4 then raise exception 'Deletion failed'; end if;
  reset role;
end;
$$;
rollback;
