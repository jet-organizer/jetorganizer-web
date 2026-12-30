-- Imported evidence must remain visible without becoming a source of pilot activity.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  pilot uuid := gen_random_uuid();
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  other_owner uuid := gen_random_uuid();
  plane uuid := gen_random_uuid();
  trip uuid := gen_random_uuid();
  entry private.aircraft_logbooks;
  original public.aircraft;
  result jsonb;
  next_trip uuid;
  route text;
  draft_revision uuid;
  closed_revision uuid;
  payload jsonb;
begin
  insert into public.accounts(id,account_name) values(tenant,'Historical flight QA');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Local owner');
  insert into auth.users(id,email_confirmed_at) values(actor,now());
  insert into public.users(id,user_type,account_id) values(actor,'account',tenant);
  insert into public.user_roles(user_id,role_code) values(actor,'superadmin');
  insert into public.aircraft(id,aircraft_type,registration,aircraft_owner_id,account_id,created_by,
    fuel_unit,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,maintenance_logbook_starting_number,
    airframe_total_seconds,airframe_landings,engine_1_total_seconds,engine_1_cycles,engine_2_total_seconds,engine_2_cycles,
    apu_total_seconds,apu_cycles,fuel_on_board)
  values(plane,'AT45','QA-HISTORY',owner,tenant,actor,'LB','test@example.invalid','QA',true,
    'FLT',43,'MNT',84,362820,72,326520,63,291120,54,110520,41,3000) returning * into original;

  begin
    insert into private.aircraft_logbooks(account_id,owner_id,aircraft_id,registration,aircraft_type,
      event_id,route_key,origin,destination,scheduled,timing,crew,flown,updated_by,
      takeoff_day,takeoff_night,landing_day,landing_night,details)
    values(tenant,owner,plane,'QA-HISTORY','AT45',trip,'history','KMIA','KFLL',current_date,'00:00 UTC',
      '{}',current_date,actor,1,0,1,0,'{"landing_total":1}');
    raise exception 'Native closure without a pilot succeeded';
  exception when check_violation then null; end;

  insert into private.aircraft_logbooks(account_id,owner_id,aircraft_id,registration,aircraft_type,
    event_id,route_key,origin,destination,scheduled,timing,crew,flown,updated_by,
    bubble_logbook_id,number,details,print_context,fuel_unit)
  values(tenant,owner,plane,'QA-HISTORY','AT45',trip,'history','KFLL','KOPF',current_date,'23:42 UTC',
    '{}',current_date,actor,'123456x123456','FLT-00042','{"landing_total":1,"flight_minutes":12,"block_minutes":16}',
    '{"airframe":362100,"landings":71}', 'LB') returning * into entry;
  if exists(select from private.completed_activity where id=entry.id) then raise exception 'Pilot credit created'; end if;
  begin
    delete from private.aircraft_logbooks where id=entry.id;
    raise exception 'Deleted imported evidence';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  set local role authenticated;
  result:=public.aircraft_logbooks_list()->0;
  if result->>'number' is distinct from 'FLT-00042' or result->>'write' is distinct from 'false'
     or result->>'manage' is distinct from 'false' or result ? 'bubble_logbook_id'
     or result#>>'{details,landing_total}' is distinct from '1' then raise exception 'Incorrect history visibility'; end if;
  if public.logbook_document(entry.revision)#>>'{context,airframe}' is distinct from '362100'
     then raise exception 'Missing historical opening balance'; end if;
  begin
    perform public.change_aircraft_logbook(trip,'history',entry.revision,'void','{"reason":"QA"}');
    raise exception 'Voided an imported flight';
  exception when insufficient_privilege then null; end;
  reset role;
  if (select a from public.aircraft a where a.id=plane) is distinct from original or
     (select b from private.aircraft_logbooks b where b.id=entry.id) is distinct from entry
     then raise exception 'Posted or changed imported values'; end if;

  -- Same account, different owners. A revision URL must never grant access on its own.
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(other_owner,tenant,'Other owner');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[pilot,owner_a,owner_b]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id,full_name) values
    (pilot,'account',tenant,null,'Test Pilot'),(owner_a,'aircraft_owner',tenant,owner,'Owner A'),
    (owner_b,'aircraft_owner',tenant,other_owner,'Owner B');
  insert into public.user_roles(user_id,role_code) values(pilot,'pilot'),(owner_a,'superadmin'),(owner_b,'superadmin');
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(pilot,'AT45');
  insert into private.pilot_aircraft(user_id,aircraft_id) values(pilot,plane);
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  set local role authenticated;
  if public.aircraft_logbooks_list()#>>'{0,number}' is distinct from entry.number
     or public.logbook_document(entry.revision)->>'number' is distinct from entry.number
     then raise exception 'Matching owner cannot read imported flight'; end if;
  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  if public.aircraft_logbooks_list() is distinct from '[]'::jsonb or public.logbook_document(entry.revision) is not null
     then raise exception 'Cross-owner historical read'; end if;

  perform set_config('request.jwt.claim.sub',actor::text,true);
  next_trip:=public.change_schedule(plane,null,null,jsonb_build_object('kind','Flight','details',
    jsonb_build_object('trip','One way','crew',array[pilot],'pic',pilot,'legs',jsonb_build_array(
      jsonb_build_object('from',jsonb_build_object('id',20757),'to',jsonb_build_object('id',3685),
        'date',(now() at time zone 'UTC')::date,'time','12:00','reference','Departure',
        'passengers','[]'::jsonb,'requirements','[]'::jsonb)))),false);
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  select value into strict result from jsonb_array_elements(public.aircraft_logbooks_list())
    where value->>'event_id'=next_trip::text;
  if result->>'write' is distinct from 'true' or public.logbook_document(entry.revision) is null
     then raise exception 'Assigned pilot missing access'; end if;
  route:=result->>'route_key';
  payload:=jsonb_build_object('member',pilot,'flown',(now() at time zone 'UTC')::date,
    'out','19:10','off','19:12','on','19:26','in','19:30','fuel_off',3000,'fuel_on',2800,
    'takeoff_day',1,'takeoff_night',0,'landing_day',1,'landing_night',0);
  perform public.change_aircraft_logbook(next_trip,route,(result->>'revision')::uuid,'draft',payload);
  select value into strict result from jsonb_array_elements(public.aircraft_logbooks_list())
    where value->>'event_id'=next_trip::text;
  draft_revision:=(result->>'revision')::uuid;
  if result->>'status' is distinct from 'Incomplete' or result->>'number' is not null
     or public.logbook_document(draft_revision) is not null then raise exception 'Draft issued a document'; end if;
  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  begin
    perform public.change_aircraft_logbook(next_trip,route,draft_revision,'close',payload);
    raise exception 'Cross-owner closure';
  exception when serialization_failure or insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  perform public.change_aircraft_logbook(next_trip,route,draft_revision,'close',payload);
  begin
    perform public.change_aircraft_logbook(next_trip,route,draft_revision,'close',payload);
    raise exception 'Repeated closure';
  exception when serialization_failure then null; end;
  select value into strict result from jsonb_array_elements(public.aircraft_logbooks_list())
    where value->>'event_id'=next_trip::text;
  closed_revision:=(result->>'revision')::uuid;
  if result->>'number' is distinct from 'FLT-00043' or result#>>'{details,flight_minutes}' is distinct from '14'
     or result#>>'{details,block_minutes}' is distinct from '20' or public.logbook_document(draft_revision) is not null
     or public.logbook_document(closed_revision)#>>'{context,airframe}' is distinct from '362820'
     then raise exception 'Unexpected first flight after import'; end if;
  perform set_config('request.jwt.claim.sub',owner_a::text,true);
  select value into strict result from jsonb_array_elements(public.aircraft_logbooks_list())
    where value->>'event_id'=next_trip::text;
  if public.logbook_document(closed_revision)->>'number' is distinct from 'FLT-00043'
     or result->>'write' is distinct from 'false' or result->>'manage' is distinct from 'false'
     then raise exception 'Incorrect owner access to account pilot flight'; end if;
  perform set_config('request.jwt.claim.sub',owner_b::text,true);
  if public.aircraft_logbooks_list() is distinct from '[]'::jsonb or public.logbook_document(closed_revision) is not null
     then raise exception 'Cross-owner closed flight read'; end if;
  reset role;
  if not exists(select from public.aircraft where id=plane and airframe_total_seconds=363660 and airframe_landings=73
      and engine_1_total_seconds=327360 and engine_2_total_seconds=291960 and engine_1_cycles=64 and engine_2_cycles=55
      and apu_total_seconds=110520 and apu_cycles=41 and fuel_on_board=2800
      and aircraft_logbook_starting_number=44 and maintenance_logbook_starting_number=84)
     or (select count(*) from private.completed_activity where member=pilot)<>1
     or (select b from private.aircraft_logbooks b where b.id=entry.id) is distinct from entry
     then raise exception 'First closure disturbed history, credit or numbering'; end if;
  delete from private.pilot_aircraft where user_id=pilot and aircraft_id=plane;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  set local role authenticated;
  if public.aircraft_logbooks_list() is distinct from '[]'::jsonb or public.logbook_document(entry.revision) is not null
     or public.logbook_document(closed_revision) is not null then raise exception 'Revoked assignment still readable'; end if;
  reset role;
end;
$$;
rollback;
