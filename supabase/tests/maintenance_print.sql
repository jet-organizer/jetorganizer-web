-- JET-42. Only published revisions of a currently readable folio may be printed.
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
  watch bigint;
  action bigint;
  revision uuid;
  proposal uuid;
  original jsonb;
  summary jsonb;
  log jsonb;
  stroke jsonb:='[{"x":10,"y":6,"start":true},{"x":25,"y":12},{"x":36,"y":28}]';
  fresh jsonb:='[{"x":1,"y":44,"start":true},{"x":60,"y":50},{"x":70,"y":35}]';
  first_revision uuid; edited uuid; rejected uuid; another uuid;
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
  insert into private.crew_records(member,kind,issued,expires,details)
    select id,'license',today-3,today,jsonb_build_object('number',id::text,'licenseType','A&P','authority','Test')
    from unnest(array[signer,inspector]) id;
  perform set_config('request.jwt.claim.sub',signer::text,true);
  report:=(public.submit_maintenance_report(plane,gen_random_uuid(),today,'KOPF','Original','33','101','[]')->>'id')::uuid;
  first_revision:=(public.maintenance_print_history(report)#>>'{0,id}')::uuid;
  another:=public.report_maintenance(plane,gen_random_uuid(),today,'KOPF','Different folio');
  perform public.edit_maintenance_report(report,first_revision,'KMIA','Edited','33','20','Verify station','{}','[]');
  edited:=(public.maintenance_print_history(report)#>>'{0,id}')::uuid;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'watch',signer,'Test signer','technician') returning id into watch;
  original:=jsonb_build_object('signer',signer,'license',signer::text,'signed_at',now(),'points',stroke);
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature)
    values(report,watch,1,'Watch note',signer,'original',original) returning id into revision;
  insert into private.maintenance_attachments(version_id,filename,mime,content)
    values(revision,'proof.pdf','application/pdf',convert_to('%PDF-1.4 test','utf8'));
  set local role anon;
  begin
    perform public.maintenance_document(report,revision);
    raise exception 'Anonymous access';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  log:=public.maintenance_document(report,first_revision);
  if log is null or not (log @> '{"version":1,"station":"KOPF","chapter":"33","section":"101","historical":true}')
    or log#>>'{actions,0,detail}' is distinct from 'Original' or jsonb_array_length(log->'actions')<>1
    then raise exception 'Original report not preserved'; end if;
  log:=public.maintenance_document(report,edited);
  if log->>'station' is distinct from 'KMIA' or log->>'section' is distinct from '20'
    or log#>>'{actions,0,amendment,reason}' is distinct from 'Verify station'
    or public.maintenance_document(another,edited) is not null then raise exception 'Wrong edited report'; end if;
  summary:=public.maintenance_document(report,revision);
  if summary#>>'{actions,1,detail}' is distinct from 'Watch note' or summary#>>'{actions,1,files,0}' is distinct from 'proof.pdf'
    or summary::text ~ '"(points|credential|data|signer)"' or length(summary#>>'{actions,1,signature,mask}')<>4052
    or summary->>'historical' is distinct from 'false' then raise exception 'Unsafe document'; end if;
  rejected:=public.request_maintenance_correction(report,revision,watch,'Pending','QA',fresh);
  if public.maintenance_document(report,rejected) is not null or public.maintenance_document(report,revision) is distinct from summary
    then raise exception 'Pending change printed'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.review_maintenance_correction(report,rejected,false,'Incorrect');
  perform set_config('request.jwt.claim.sub',signer::text,true);
  proposal:=public.request_maintenance_correction(report,revision,watch,'Amended','QA',jsonb_set(fresh,'{1,x}','52'));
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.review_maintenance_correction(report,proposal,true,null);
  log:=public.maintenance_document(report,proposal);
  if log#>>'{actions,1,detail}' is distinct from 'Amended' or log#>>'{actions,1,amendment,reviewer}' is distinct from 'Reviewer'
    or log->>'version' is distinct from '4' or public.maintenance_document(report,rejected) is not null
    or jsonb_array_length(public.maintenance_print_history(report))<>4
    or public.maintenance_document(report,revision)#>>'{actions,1,detail}' is distinct from 'Watch note'
    then raise exception 'Incorrect published history'; end if;
  perform set_config('request.jwt.claim.sub',other::text,true);
  if public.maintenance_print_history(report)<>'[]' or public.maintenance_document(report,first_revision) is not null
    or public.maintenance_document(report,proposal) is not null then raise exception 'Cross-tenant print'; end if;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  if public.maintenance_print_history(report)<>'[]' or public.maintenance_document(report,proposal) is not null
    then raise exception 'Pilot without type rating'; end if;
  reset role;
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(pilot,'AT45');
  set local role authenticated;
  if public.maintenance_document(report,first_revision) is null or public.maintenance_document(report,proposal) is null
    then raise exception 'Assigned pilot blocked'; end if;
  reset role;
  delete from private.pilot_aircraft where user_id=pilot;
  set local role authenticated;
  if public.maintenance_print_history(report)<>'[]' or public.maintenance_document(report,first_revision) is not null
    or public.maintenance_document(report,proposal) is not null then raise exception 'Revoked pilot access'; end if;
  perform set_config('request.jwt.claim.sub',inspector::text,true);
  if public.maintenance_document(report,first_revision) is null then raise exception 'Assigned technician blocked'; end if;
  reset role;
  delete from private.technician_aircraft where user_id=inspector;
  set local role authenticated;
  if public.maintenance_print_history(report)<>'[]' or public.maintenance_document(report,first_revision) is not null
    or public.maintenance_document(report,proposal) is not null then raise exception 'Revoked technician access'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'void',manager,'Reviewer','manager') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision)
    values(report,action,1,'Test void',manager,'original') returning id into revision;
  if public.maintenance_document(report,first_revision)->>'voided' is distinct from 'true'
    or public.maintenance_document(report,revision)->>'voided' is distinct from 'true'
    then raise exception 'Unmarked void'; end if;
end;
$$;
rollback;
