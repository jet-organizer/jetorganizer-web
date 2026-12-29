-- JET-46. Exercise both the local simulation and the hosted server-only grants.
begin;
do $$
declare
  tenant uuid:=gen_random_uuid();
  owner uuid:=gen_random_uuid();
  plane uuid:=gen_random_uuid();
  signer uuid:=gen_random_uuid();
  inspector uuid:=gen_random_uuid();
  pilot uuid:=gen_random_uuid();
  manager uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  outside uuid:=gen_random_uuid();
  today date:=(now() at time zone 'UTC')::date;
  report uuid;
  first_revision uuid; edited uuid;
  action bigint;
  local_test boolean:=to_regclass('auth.local_migrations') is not null;
  first_attempt uuid:=gen_random_uuid();
  retry uuid:=gen_random_uuid();
  resend uuid:=gen_random_uuid();
  dest text:='qa@example.invalid';
  cc text:='cc@example.invalid';
  snapshot jsonb;
  context jsonb;
begin
  insert into public.accounts(id,account_name) values(tenant,'Test print'),(outside,'Outside');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Test owner');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[signer,inspector,pilot,manager,other]) id;
  insert into public.users(id,user_type,account_id,full_name) values
    (pilot,'account',tenant,'Test pilot'),
    (signer,'account',tenant,'Test signer'),(inspector,'account',tenant,'Test inspector'),
    (manager,'account',tenant,'Reviewer'),(other,'account',outside,'Other account');
  insert into public.user_roles(user_id,role_code) values(signer,'superadmin'),(signer,'technician'),
    (inspector,'technician'),(pilot,'pilot'),(manager,'admin'),(other,'superadmin');
  insert into public.aircraft(id,registration,aircraft_type,aircraft_owner_id,account_id,created_by,
    fuel_unit,fuel_on_board,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,
    maintenance_logbook_starting_number,airframe_total_seconds,airframe_landings,next_maintenance_date)
    values(plane,'QA-PRINT','AT45',owner,tenant,manager,'LB',3000,'qa@example.invalid','TEST',true,
      'FLT',43,'MNT',81,362820,72,today+30);
  insert into private.technician_aircraft(user_id,aircraft_id) values(signer,plane),(inspector,plane);
  insert into private.pilot_aircraft(user_id,aircraft_id) values(pilot,plane);
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(pilot,'AT45');
  perform set_config('request.jwt.claim.sub',signer::text,true);
  report:=(public.submit_maintenance_report(plane,gen_random_uuid(),today,'KOPF','Original','33','101','[]')->>'id')::uuid;
  first_revision:=(public.maintenance_print_history(report)#>>'{0,id}')::uuid;
  perform public.edit_maintenance_report(report,first_revision,'KMIA','Edited','33','20','Verify station','{}','[]');
  edited:=(public.maintenance_print_history(report)#>>'{0,id}')::uuid;
  snapshot:=public.maintenance_document(report,edited);
  update public.aircraft set additional_maintenance_email='QA@example.invalid' where id=plane;
  if (public.maintenance_tracking_preview(report)->>'cc') is not null then raise exception 'Duplicate address'; end if;
  update public.aircraft set additional_maintenance_email=cc where id=plane;
  if has_function_privilege('anon','public.maintenance_tracking_preview(uuid)','execute')
    or has_function_privilege('authenticated','private.maintenance_tracking_context(uuid,uuid)','execute')
    or has_table_privilege('authenticated','private.maintenance_tracking_attempts','select')
    or has_function_privilege('authenticated','public.reserve_maintenance_tracking(uuid,uuid,uuid,uuid,text,text,uuid)','execute')<>local_test
    or has_function_privilege('authenticated','public.finish_maintenance_tracking(uuid,text)','execute')<>local_test
    then raise exception 'Unexpected grants'; end if;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  if public.maintenance_document(report,edited) is null or public.maintenance_tracking_preview(report) is not null
    then raise exception 'Reader can send'; end if;
  perform set_config('request.jwt.claim.sub',other::text,true);
  if public.maintenance_tracking_preview(report) is not null then raise exception 'Foreign account'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  context:=public.maintenance_tracking_preview(report);
  if context is null or context->>'to' is distinct from dest or context->>'cc' is distinct from cc
    or context->>'revision' is distinct from edited::text then raise exception 'Wrong recipients or revision'; end if;
  perform set_config('request.jwt.claim.sub',inspector::text,true);
  if public.maintenance_tracking_preview(report) is null then raise exception 'Technician denied'; end if;
  reset role;
  delete from private.technician_aircraft where user_id=inspector;
  if public.maintenance_tracking_preview(report) is not null then raise exception 'Revoked technician'; end if;
  if not local_test then
    perform set_config('request.jwt.claim.sub','',true);
    set local role service_role;
  else
    set local role authenticated;
  end if;
  if public.reserve_maintenance_tracking(report,inspector,first_attempt,edited,dest,cc,null)
    or public.reserve_maintenance_tracking(report,pilot,first_attempt,edited,dest,cc,null)
    or public.reserve_maintenance_tracking(report,other,first_attempt,edited,dest,cc,null)
    then raise exception 'Unauthorized reservation'; end if;
  if local_test then perform set_config('request.jwt.claim.sub',manager::text,true); end if;
  if public.reserve_maintenance_tracking(report,manager,first_attempt,first_revision,dest,cc,null)
    or public.reserve_maintenance_tracking(report,manager,first_attempt,edited,cc,dest,null)
    or public.reserve_maintenance_tracking(report,manager,first_attempt,edited,dest,null,null)
    then raise exception 'Stale or modified request'; end if;
  if not public.reserve_maintenance_tracking(report,manager,first_attempt,edited,dest,cc,null)
    or public.reserve_maintenance_tracking(report,manager,retry,edited,dest,cc,first_attempt)
    then raise exception 'Reservation or in-flight duplicate'; end if;
  if not public.finish_maintenance_tracking(first_attempt,'failed')
    or public.finish_maintenance_tracking(first_attempt,'failed')
    or public.reserve_maintenance_tracking(report,manager,first_attempt,edited,dest,cc,first_attempt)
    or public.reserve_maintenance_tracking(report,manager,retry,edited,dest,cc,null)
    then raise exception 'Duplicate or stale retry'; end if;
  if not public.reserve_maintenance_tracking(report,manager,retry,edited,dest,cc,first_attempt)
    or public.finish_maintenance_tracking(retry,case when local_test then 'sent' else 'simulated' end)
    or not public.finish_maintenance_tracking(retry,case when local_test then 'simulated' else 'sent' end)
    then raise exception 'Failed retry or mode isolation'; end if;
  if not public.reserve_maintenance_tracking(report,manager,resend,edited,dest,cc,retry)
    or not public.finish_maintenance_tracking(resend,case when local_test then 'simulated' else 'unconfirmed' end)
    then raise exception 'Explicit resend'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',signer::text,true);
  context:=public.maintenance_tracking_preview(report);
  if jsonb_array_length(context->'history') is distinct from 3 or context#>>'{history,0,id}' is distinct from resend::text
    or context#>>'{history,0,actor}' is distinct from 'Reviewer' or context#>>'{history,1,cc}' is distinct from cc
    or context#>>'{history,2,outcome}' is distinct from 'failed' or context#>>'{history,1,version}' is distinct from '2'
    or public.maintenance_document(report,edited) is distinct from snapshot then raise exception 'Audit or folio mutation'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'void',manager,'Reviewer','manager') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision)
    values(report,action,1,'Test void',manager,'original');
  if public.maintenance_tracking_preview(report) is not null then raise exception 'Voided entry'; end if;
end;
$$;
rollback;
