-- Imported evidence must remain visible without becoming a source of pilot activity.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  plane uuid := gen_random_uuid();
  trip uuid := gen_random_uuid();
  entry private.aircraft_logbooks;
  original public.aircraft;
  result jsonb;
begin
  insert into public.accounts(id,account_name) values(tenant,'Historical flight QA');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Local owner');
  insert into auth.users(id,email_confirmed_at) values(actor,now());
  insert into public.users(id,user_type,account_id) values(actor,'account',tenant);
  insert into public.user_roles(user_id,role_code) values(actor,'superadmin');
  insert into public.aircraft(id,aircraft_type,registration,aircraft_owner_id,account_id,created_by,
    fuel_unit,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,maintenance_logbook_starting_number,
    airframe_total_seconds,airframe_landings,engine_1_total_seconds,engine_1_cycles,engine_2_total_seconds,engine_2_cycles)
  values(plane,'AT45','QA-HISTORY',owner,tenant,actor,'LB','test@example.invalid','QA',true,
    'FLT',43,'MNT',84,360000,70,360000,70,360000,70) returning * into original;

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
  values(tenant,owner,plane,'QA-HISTORY','AT45',trip,'history','KMIA','KFLL',current_date,'00:00 UTC',
    '{}',current_date,actor,'123456x123456','FLT-00042','{"landing_total":1,"flight_minutes":20}',
    '{"airframe":358800,"landings":69}', 'LB') returning * into entry;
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
  if public.logbook_document(entry.revision)#>>'{context,airframe}' is distinct from '358800'
     then raise exception 'Missing historical opening balance'; end if;
  begin
    perform public.change_aircraft_logbook(trip,'history',entry.revision,'void','{"reason":"QA"}');
    raise exception 'Voided an imported flight';
  exception when insufficient_privilege then null; end;
  reset role;
  if (select a from public.aircraft a where a.id=plane) is distinct from original or
     (select b from private.aircraft_logbooks b where b.id=entry.id) is distinct from entry
     then raise exception 'Posted or changed imported values'; end if;
end;
$$;
rollback;
