-- JET-82. Run on isolated databases with and without the local marker.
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
  vendor uuid:=gen_random_uuid();
  foreign_vendor uuid:=gen_random_uuid();
  success text:=case when local_test then 'simulated' else 'sent' end;
  old_report uuid; old_version uuid; replacement uuid:=gen_random_uuid();
  expired uuid:=gen_random_uuid();
  access_result jsonb;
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
    values(plane,'QA-REPAIR','AT45',owner,tenant,manager,'LB',3000,'qa@example.invalid','TEST',true,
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
  insert into private.repair_vendors(id,account_id,company) values(vendor,tenant,'Test Shop'),(foreign_vendor,outside,'Foreign');
  if has_function_privilege('anon','public.read_repair(text,text)','execute')
    or has_function_privilege('authenticated','public.read_repair(text,text)','execute')<>local_test
    or has_function_privilege('authenticated','public.reserve_repair(uuid,uuid,uuid,uuid,uuid,text,text,uuid,text,text)','execute')<>local_test
    or has_function_privilege('authenticated','public.finish_repair(uuid,text)','execute')<>local_test
    or has_function_privilege('authenticated','private.repair_report(uuid,uuid)','execute')
    or has_table_privilege('authenticated','private.repair_access','select') then raise exception 'Excess grants'; end if;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',other::text,true);
  if public.maintenance_repair_preview(report) is not null then raise exception 'Other account'; end if;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  context:=public.maintenance_repair_preview(report);
  if context#>>'{current,revision}' is distinct from edited::text or context#>>'{vendors,0,name}' is distinct from 'Test Shop'
    or jsonb_array_length(context->'vendors')<>1 then raise exception 'Pilot or vendor scope'; end if;
  perform set_config('request.jwt.claim.sub',inspector::text,true);
  if public.maintenance_repair_preview(report) is null then raise exception 'Assigned technician'; end if;
  reset role;
  delete from private.technician_aircraft where user_id=inspector;
  if public.maintenance_repair_preview(report) is not null then raise exception 'Revoked technician'; end if;
  if local_test then set local role authenticated;
  else perform set_config('request.jwt.claim.sub','',true); set local role service_role; end if;
  if public.reserve_repair(report,inspector,first_attempt,edited,vendor,'Test Shop',dest,null,repeat('a',64),repeat('b',64))
    then raise exception 'Revoked sender'; end if;
  if local_test then perform set_config('request.jwt.claim.sub',pilot::text,true); end if;
  if public.reserve_repair(report,pilot,first_attempt,first_revision,vendor,'Test Shop',dest,null,repeat('a',64),repeat('b',64))
    or public.reserve_repair(report,pilot,first_attempt,edited,foreign_vendor,'Foreign',dest,null,repeat('a',64),repeat('b',64))
    or public.reserve_repair(report,pilot,first_attempt,edited,vendor,'Changed',dest,null,repeat('a',64),repeat('b',64))
    then raise exception 'Stale report or wrong vendor'; end if;
  if not public.reserve_repair(report,pilot,first_attempt,edited,vendor,'Test Shop',dest,null,repeat('a',64),repeat('b',64))
    or public.reserve_repair(report,pilot,retry,edited,vendor,'Test Shop',dest,first_attempt,repeat('c',64),repeat('d',64))
    or public.read_repair(repeat('a',64),repeat('b',64)) is not null then raise exception 'In-flight request'; end if;
  if not public.finish_repair(first_attempt,'failed') or public.finish_repair(first_attempt,success)
    or public.read_repair(repeat('a',64),repeat('b',64)) is not null
    or public.reserve_repair(report,pilot,retry,edited,vendor,'Test Shop',dest,null,repeat('c',64),repeat('d',64))
    then raise exception 'Failed attempt or duplicate'; end if;
  if not public.reserve_repair(report,pilot,retry,edited,vendor,'Test Shop',dest,first_attempt,repeat('c',64),repeat('d',64))
    or not public.finish_repair(retry,success) then raise exception 'Retry'; end if;
  if public.read_repair(repeat('c',64),repeat('a',64)) is not null or public.read_repair(repeat('e',64),repeat('d',64)) is not null
    then raise exception 'Bad link or code'; end if;
  access_result:=public.read_repair(repeat('c',64),repeat('d',64));
  if access_result is distinct from jsonb_build_object('registration','QA-REPAIR','folio','MNT-00081',
    'date',today,'station','KMIA','detail','Edited','ata','33-20') then raise exception 'Unexpected disclosure %',access_result; end if;
  if not public.reserve_repair(report,pilot,resend,edited,vendor,'Test Shop',dest,retry,repeat('e',64),repeat('f',64))
    or not public.finish_repair(resend,success) or public.read_repair(repeat('c',64),repeat('d',64)) is not null
    or public.read_repair(repeat('e',64),repeat('f',64)) is distinct from access_result then raise exception 'Resend'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  context:=public.maintenance_repair_preview(report);
  if context#>>'{history,0,vendor}' is distinct from 'Test Shop' or context#>>'{history,0,email}' is distinct from dest
    or jsonb_array_length(context->'history')<>3 or context::text ~ '(link_hash|proof_hash)'
    or public.maintenance_repair_summary()->>report::text is distinct from 'true'
    or public.maintenance_document(report,edited) is distinct from snapshot then raise exception 'History or mutation'; end if;
  perform set_config('request.jwt.claim.sub',other::text,true);
  if public.maintenance_repair_summary() ? report::text then raise exception 'Cross-tenant summary'; end if;
  delete from private.pilot_aircraft where user_id=pilot;
  if public.read_repair(repeat('e',64),repeat('f',64)) is not null then raise exception 'Sender revoked'; end if;
  insert into private.pilot_aircraft(user_id,aircraft_id) values(pilot,plane);
  -- Check expiry on a different folio without a superseding request.
  perform set_config('request.jwt.claim.sub',signer::text,true);
  old_report:=public.report_maintenance(plane,gen_random_uuid(),today,'KOPF','Older request');
  old_version:=(public.maintenance_print_history(old_report)#>>'{0,id}')::uuid;
  insert into private.maintenance_repairs(request_id,entry_id,version_id,revision_number,actor_id,actor_name,vendor_id,company,recipient,attempted_at)
    values(expired,old_report,old_version,1,pilot,'Pilot',vendor,'Test Shop',dest,now()-interval '73 hours');
  insert into private.repair_access(request_id,link_hash,proof_hash) values(expired,repeat('1',64),repeat('2',64));
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  perform public.finish_repair(expired,success);
  if public.read_repair(repeat('1',64),repeat('2',64)) is not null then raise exception 'Expired access'; end if;
  for i in 1..5 loop perform public.read_repair(repeat('e',64),repeat('0',64)); end loop;
  if public.read_repair(repeat('e',64),repeat('f',64)) is not null then raise exception 'Lockout failed'; end if;
  if not public.reserve_repair(report,pilot,replacement,edited,vendor,'Test Shop',dest,resend,repeat('3',64),repeat('4',64))
    or not public.finish_repair(replacement,success) or public.read_repair(repeat('3',64),repeat('4',64)) is null
    then raise exception 'Fresh request after lockout'; end if;
  perform set_config('request.jwt.claim.sub',signer::text,true);
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'watch',signer,'Tech','technician') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision)
    values(report,action,1,'Test watch',signer,'original');
  if public.maintenance_repair_preview(report)->>'current' is null then raise exception 'Open MWI'; end if;
  if public.read_repair(repeat('3',64),repeat('4',64)) is not null then raise exception 'Replaced revision'; end if;
  if public.maintenance_repair_summary()->>report::text is distinct from 'false' then raise exception 'Old sent badge'; end if;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'defer',pilot,'Pilot','pilot') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,category,due_date)
    values(report,action,1,'Test deferral',pilot,'original','B',today+3);
  if public.maintenance_repair_preview(report)->>'current' is null then raise exception 'Outstanding DMI'; end if;
  perform set_config('request.jwt.claim.sub',signer::text,true);
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'resolve_dmi',signer,'Tech','technician') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature)
    values(report,action,1,'Resolved',signer,'original',jsonb_build_object('signer',signer,'license','TEST-ONLY',
      'signed_at',now(),'points','[{"x":1,"y":1},{"x":3,"y":2}]'::jsonb));
  if public.maintenance_repair_preview(report)->>'current' is not null then raise exception 'Resolved DMI'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(old_report,'void',manager,'Admin','manager') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision)
    values(old_report,action,1,'Test void',manager,'original');
  if public.maintenance_repair_preview(old_report)->>'current' is not null then raise exception 'Void'; end if;
end;
$$;
rollback;
