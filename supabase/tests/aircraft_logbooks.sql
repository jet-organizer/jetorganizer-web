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
  plan_rev uuid;
  original jsonb;
  sheet jsonb;
  receipt uuid;
  candidate jsonb;
  invalid jsonb;
begin
  if private.convert_logbook_uplift(100,'IMP GL','LB')<>804.64
    or private.convert_logbook_uplift(100,'LTS','LB')<>177
    or private.convert_logbook_uplift(100,'GL','KG')<>303.91
    or private.convert_logbook_uplift(100,'IMP GL','GL')<>120.09
    then raise exception 'Incorrect uplift conversion'; end if;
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
  update public.aircraft set fuel_on_board=3000 where id=plane;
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
  original := (activity-'{aircraft_type,source}'::text[]) ||
    '{"out":"23:50","off":"23:53","on":"00:05","in":"00:08","apu_minutes":15,"apu_cycles":1,
       "fuel_off":3670,"fuel_on":2900,"uplift":670}'::jsonb || jsonb_build_object('uplift_date',day0);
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
    perform from private.logbook_history;
    raise exception 'Direct audit read allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform from private.aircraft_logbooks;
    raise exception 'Direct read allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original||jsonb_build_object('member',reader));
    raise exception 'Non-crew assignment';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.aircraft_logbooks_list()<>'[]' then raise exception 'Tenant leak'; end if;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original);
    raise exception 'Cross-tenant write';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',reader::text,true);
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original);
    raise exception 'Reader write';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',owner_admin::text,true);
  if not (public.aircraft_logbooks_list()->0->'pilots' ? second::text) then raise exception 'Owner pilot unavailable'; end if;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original);
    raise exception 'Owner credited account pilot outside directory';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original||jsonb_build_object('flown',day0+1));
    raise exception 'Future counts';
  exception when check_violation then null; end;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original||'{"landing_night":0,"landing_day":0}');
    raise exception 'No landing';
  exception when check_violation then null; end;
  rows := public.manage_pilot_activity(pilot,'create',null,null,activity);
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original);
    raise exception 'Double counted manual activity';
  exception when exclusion_violation then null; end;
  perform public.manage_pilot_activity(pilot,'delete',(rows->0->>'id')::uuid,(rows->0->>'revision')::uuid);
  perform public.manage_pilot_activity(pilot,'create',null,null,activity||'{"source":"external","landing_day":0}');
  plan_rev:=rev;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  perform public.change_aircraft_logbook(event,route,rev,'draft','{"remark":"Not yet flown"}');
  entry:=public.aircraft_logbooks_list()->0;
  if public.logbook_document((entry->>'revision')::uuid) is not null then raise exception 'Printed draft'; end if;
  if entry->>'status'<>'Incomplete' or entry->>'number' is not null then raise exception 'Draft %',entry; end if;
  rev:=(entry->>'revision')::uuid;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original-'member');
    raise exception 'Missing pilot accepted';
  exception when check_violation then null; end;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original||jsonb_build_object('member',second));
    raise exception 'Pilot credited another pilot';
  exception when insufficient_privilege then null; end;
  perform public.change_aircraft_logbook(event,route,rev,'close',original);
  perform set_config('request.jwt.claim.sub',admin::text,true);
  if not exists(select from public.aircraft where id=plane and airframe_total_seconds=720 and airframe_landings=2
    and engine_2_cycles=1 and apu_total_seconds=900 and fuel_on_board=2900 and aircraft_logbook_starting_number=13
    and maintenance_logbook_starting_number=5) then raise exception 'Wrong aircraft totals'; end if;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',original);
    raise exception 'Duplicate leg';
  exception when serialization_failure then null; end;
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
  rev:=(entry->>'revision')::uuid;
  sheet:=public.logbook_document(rev);
  if sheet is null or not (sheet @> '{"number":"LOG-00012","status":"Filled","context":{"passengers":["Test Passenger"],
    "crew":[{"role":"pic","name":"Test Pilot"},{"role":"sic","name":"Test Copilot"}],
    "airframe":0,"landings":0,"engineTimes":[0],"engineCycles":[0],"apuTime":0}}')
    or sheet::text like '%qa@example.com%' then raise exception 'Invalid trip document %',sheet; end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.logbook_document(rev) is not null then raise exception 'Cross-tenant print'; end if;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  if public.logbook_document(rev) is distinct from sheet then raise exception 'Pilot cannot print'; end if;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'request',original||'{"landing_day":4,"reason":"  "}');
    raise exception 'No reason';
  exception when check_violation then null; end;
  perform public.change_aircraft_logbook(event,route,rev,'request',original||'{"landing_day":4,"reason":"Check"}');
  entry:=public.aircraft_logbooks_list()->0;
  if public.logbook_document(rev) is not null or public.logbook_document((entry->>'revision')::uuid) is distinct from sheet
    then raise exception 'Printed stale revision or pending request'; end if;
  if entry#>>'{details,landing_day}'<>'1' or entry#>>'{request,data,landing_day}'<>'4' then raise exception 'Early credit'; end if;
  rev:=(entry->>'revision')::uuid;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'approve',null);
    raise exception 'Pilot approval';
  exception when insufficient_privilege then null; end;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'void','{"reason":"test"}');
    raise exception 'Pilot void';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.change_aircraft_logbook(event,route,rev,'reject','{"reason":"Wrong count"}');
  entry:=public.aircraft_logbooks_list()->0;
  perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'request',
    original||jsonb_build_object('member',second,'flown',day0-1,'landing_night',4,'on','00:07','reason','Correction'));
  entry:=public.aircraft_logbooks_list()->0;
  rev:=(entry->>'revision')::uuid;
  perform public.change_aircraft_logbook(event,route,rev,'approve','{"landing_day":90}');
  if not exists(select from public.aircraft where id=plane and airframe_total_seconds=840 and airframe_landings=5
    and engine_1_cycles=1 and fuel_on_board=2900) then raise exception 'Wrong correction'; end if;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'approve',null);
    raise exception 'Stale review';
  exception when serialization_failure then null; end;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'delete',null);
    raise exception 'Deletion bypass';
  exception when invalid_parameter_value then null; end;
  report := public.landing_currency(plane,array[pilot,second],array[day0+1]);
  if not report->'checks' @> jsonb_build_array(
    jsonb_build_object('pilot',pilot,'counts','{"total":1}'::jsonb),
    jsonb_build_object('pilot',second,'counts','{"total":5}'::jsonb)) then raise exception 'Wrong edit %',report; end if;
  perform public.change_schedule(plane,event,plan_rev,null,false);
  entry := public.aircraft_logbooks_list()->0;
  if public.logbook_document((entry->>'revision')::uuid)->'context' is distinct from sheet->'context'
    or public.logbook_document((entry->>'revision')::uuid)#>>'{details,flight_minutes}' is distinct from '14'
    then raise exception 'Amendment lost trip or changed opening totals'; end if;
  if entry#>>'{details,flown}' is distinct from (day0-1)::text then raise exception 'Schedule changed history'; end if;
  reset role;
  update public.users set aircraft_owner_id=other_owner where id=owner_admin;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_admin::text,true);
  if public.aircraft_logbooks_list()<>'[]' then raise exception 'Owner leak'; end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'void','{"reason":"Canceled"}');
  entry:=public.aircraft_logbooks_list()->0;
  if public.logbook_document((entry->>'revision')::uuid)->>'status' is distinct from 'Voided' then raise exception 'Void status missing'; end if;
  if entry->>'status'<>'Voided' or entry->>'number'<>'LOG-00012' or entry#>>'{history,0,reason}'<>'Canceled'
    or entry#>>'{history,5,data,landing_night}'<>'1' or entry->>'version'<>'3'
    or not exists(select from public.aircraft where id=plane and airframe_total_seconds=0 and airframe_landings=0
      and engine_2_cycles=0 and fuel_on_board=3000 and aircraft_logbook_starting_number=13)
    or public.manage_pilot_activity(second,'list')<>'[]'
    or jsonb_array_length(public.manage_pilot_activity(pilot,'list'))<>1 then raise exception 'Wrong deletion'; end if;
  -- Two occurrences of one route must be independently creditable for the same day.
  trip := jsonb_set(jsonb_set(trip,'{details,trip}','"Multi-leg"'),'{details,legs}',
    (trip#>'{details,legs}') || jsonb_build_array((trip#>'{details,legs,0}')||'{"time":"15:00"}'));
  event := public.change_schedule(plane,null,null,trip,false);
  select jsonb_agg(value) into rows from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'status'='Pending';
  if jsonb_array_length(rows)<>2 or rows->0->>'route_key'=rows->1->>'route_key' then raise exception 'Leg identity'; end if;
  for entry in select value from jsonb_array_elements(rows) loop
    perform public.change_aircraft_logbook(event,entry->>'route_key',(entry->>'revision')::uuid,'close',
      original || case when entry=rows->0 then '{}'::jsonb else '{"fuel_off":3570,"fuel_on":2800}'::jsonb end);
  end loop;
  report := public.landing_currency(plane,array[pilot],array[day0+1]);
  if report#>>'{checks,0,counts,total}' is distinct from '5' then raise exception 'Multiple legs %',report; end if;
  -- Correct an earlier posting after a second leg has already been closed.
  select value into entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'number'='LOG-00013';
  route:=entry->>'route_key';
  perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'request',
    original||'{"reason":"Updated readings","on":"00:07","fuel_on":2880,"landing_day":2}');
  select value into entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'number'='LOG-00013';
  perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'approve',null);
  if not exists(select from public.aircraft where id=plane and airframe_total_seconds=1560 and airframe_landings=5
    and engine_2_cycles=2 and fuel_on_board=2780 and aircraft_logbook_starting_number=15)
    then raise exception 'Earlier amendment clobbered subsequent flight'; end if;
  select value into entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'number'='LOG-00013';
  perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'void','{"reason":"Duplicate"}');
  if not exists(select from public.aircraft where id=plane and airframe_total_seconds=720 and airframe_landings=2
    and engine_2_cycles=1 and fuel_on_board=2900 and aircraft_logbook_starting_number=15)
    then raise exception 'Later posting lost'; end if;
  select value into entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'number'='LOG-00013';
  begin
    perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'void','{"reason":"Retry"}');
    raise exception 'Voided twice';
  exception when serialization_failure then null; end;
  reset role;
  -- Repeat the Bubble comparison on a separate leg. Only the signed correction affects posting.
  update public.aircraft set fuel_on_board=3010 where id=plane;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  trip:=jsonb_set(jsonb_set(trip,'{details,trip}','"One way"'),'{details,legs}',jsonb_build_array(trip#>'{details,legs,0}'));
  event:=public.change_schedule(plane,null,null,trip,false);
  select value into strict entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'event_id'=event::text;
  rev:=(entry->>'revision')::uuid;
  route:=entry->>'route_key';
  candidate:=original||'{"uplift_amount":100,"uplift_unit":"GL","fuel_off":3450,"fuel_on":3000,
    "fuel_before":3010,"fuel_cause":"Maintenance Engine Run","engine_run":180,"fuel_used":1,"uplift":1,"fuel_correction":1}';
  foreach invalid in array array[candidate-'uplift_date',candidate||'{"uplift_unit":"BAD"}',
    (candidate-'{fuel_cause,engine_run}'::text[])||'{"fuel_off":3479}',candidate||'{"engine_run":-1}',
    candidate||'{"fuel_cause":"Long Taxi"}',candidate||'{"receipts":[{"id":"missing"}]}',
    candidate||'{"uploads":[{"mime":"image/png","name":"wrong.png","data":"YWJj"}]}'] loop
    begin
      perform public.change_aircraft_logbook(event,route,rev,'close',invalid);
      raise exception 'Invalid fuel data accepted %',invalid;
    exception when check_violation then null; end;
  end loop;
  begin
    perform public.change_aircraft_logbook(event,route,rev,'close',candidate||'{"fuel_before":3100}');
    raise exception 'Stale balance accepted';
  exception when serialization_failure then null; end;
  perform public.change_aircraft_logbook(event,route,rev,'draft',
    candidate||'{"uploads":[{"mime":"application/pdf","name":"fuel.pdf","data":"JVBERi0xLjQK"}]}');
  select value into entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'event_id'=event::text;
  receipt:=(entry#>>'{details,receipts,0,id}')::uuid;
  if public.logbook_receipt(receipt)->>'data' is distinct from 'JVBERi0xLjQK'
    or entry#>>'{details,uplift_date}' is distinct from day0::text or entry#>'{details,receipts,0}' ? 'data'
    or (entry->>'fuel_balance')::numeric<>3010 then raise exception 'Draft receipt or fuel mismatch'; end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.logbook_receipt(receipt) is not null then raise exception 'Cross-account receipt'; end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  candidate:=candidate||jsonb_build_object('receipts',entry#>'{details,receipts}');
  perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'close',candidate);
  select value into entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'event_id'=event::text;
  if not (entry->'details' @> '{"fuel_correction":230,"fuel_used":450,"uplift":670,"engine_run":180}')
    or not exists(select from public.aircraft where id=plane and fuel_on_board=3000)
    then raise exception 'Fuel posting mismatch %',entry; end if;
  foreach invalid in array array['{"fuel_off":3480}'::jsonb,'{"fuel_off":3681}'::jsonb] loop
    perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'request',
      (candidate-'{fuel_cause,engine_run,receipts}'::text[])||invalid||'{"reason":"Revised reading"}');
    select value into entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'event_id'=event::text;
    perform public.change_aircraft_logbook(event,route,(entry->>'revision')::uuid,'approve',null);
    select value into entry from jsonb_array_elements(public.aircraft_logbooks_list()) where value->>'event_id'=event::text;
    if entry->'details' ? 'receipts' or public.logbook_receipt(receipt) is null
      or not exists(select from public.aircraft where id=plane and fuel_on_board=3000)
      then raise exception 'Correction changed fuel on or erased history'; end if;
  end loop;
  reset role;
  delete from private.pilot_aircraft where user_id=pilot;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  if public.logbook_receipt(receipt) is not null then raise exception 'Revoked receipt access'; end if;
  if public.aircraft_logbooks_list()<>'[]' then raise exception 'Pilot read after revocation'; end if;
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
