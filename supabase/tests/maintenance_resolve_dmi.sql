-- JET-41. Test both the hosted denial and the isolated training workflow.
begin;
do $$
declare
  tenant uuid:=gen_random_uuid(); owner uuid:=gen_random_uuid(); plane uuid:=gen_random_uuid();
  tech uuid:=gen_random_uuid(); pilot uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid();
  chief uuid:=gen_random_uuid(); backup uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  today date:=(now() at time zone 'UTC')::date;
  license_id uuid; license_rev uuid; backup_license uuid; backup_revision uuid; foreign_license uuid; foreign_rev uuid;
  direct uuid; report uuid; actor uuid; target uuid; action_id bigint; result uuid; evidence uuid;
  versions uuid[]; log jsonb; before_plane jsonb; original jsonb; wrong text;
  mark jsonb:='[{"x":1,"y":1,"start":true},{"x":32,"y":50},{"x":74,"y":72}]';
  files jsonb:='[{"name":"qa.pdf","mime":"application/pdf","data":"JVBERi0xLjQ="}]';
  parts jsonb:='[{"partOff":"A","serialOff":"011","partOn":"B","serialOn":"012","tool":"","due":"2026-12-29"}]';
  bundle jsonb:=jsonb_build_object('parts',parts,'files',jsonb_set(files,'{0,partIndex}','0'));
  policy jsonb:='[{"type":"A&P","operation":"corrective"},{"type":"A&P","operation":"watch"}]';
begin
  insert into public.accounts(id,account_name) values(tenant,'DMI tests'),(other,'Other');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Test owner');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[tech,pilot,admin,outsider,chief,backup]) id;
  insert into public.users(id,user_type,account_id,full_name) values
    (tech,'account',tenant,'QA Technician'),(pilot,'account',tenant,'QA Pilot'),(backup,'account',tenant,'QA Backup'),
    (admin,'account',tenant,'QA Admin'),(outsider,'account',other,'Other technician'),(chief,'account',tenant,'QA Chief');
  insert into public.user_roles(user_id,role_code) values(tech,'technician'),(pilot,'pilot'),(backup,'technician'),
    (admin,'admin'),(admin,'technician'),(outsider,'superadmin'),(outsider,'technician'),(chief,'superadmin');
  insert into public.aircraft(id,registration,aircraft_type,aircraft_owner_id,account_id,created_by,
    fuel_unit,fuel_on_board,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,
    maintenance_logbook_starting_number,airframe_total_seconds,airframe_landings,next_maintenance_date)
    values(plane,'QA-DMI','AT45',owner,tenant,admin,'LB',3000,'qa@example.invalid','TEST',true,
      'FLT',43,'MNT',81,362820,72,today+30);
  insert into private.technician_aircraft(user_id,aircraft_id) values(tech,plane),(backup,plane);
  insert into private.inspector_aircraft(user_id,aircraft_id) values(tech,plane),(backup,plane);
  insert into private.crew_records(member,kind,issued,expires,details) values
    (backup,'license',today-4,null,'{"licenseType":"A&P","number":"TEST-3","authority":"QA"}')
    returning id,revision into backup_license,backup_revision;
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(pilot,'AT45');
  insert into private.pilot_aircraft(user_id,aircraft_id) values(pilot,plane);
  insert into private.crew_records(member,kind,issued,expires,details) values
    (tech,'license',today-4,today,'{"licenseType":"A&P","number":"TEST-1","authority":"QA"}')
    returning id,revision into license_id,license_rev;
  insert into private.crew_records(member,kind,issued,expires,details) values
    (admin,'license',today-4,null,'{"licenseType":"A&P","number":"TEST-2","authority":"QA"}')
    returning id,revision into foreign_license,foreign_rev;
  insert into private.technician_aircraft(user_id,aircraft_id) values(admin,plane);
  insert into private.inspector_aircraft(user_id,aircraft_id) values(admin,plane);
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.save_maintenance_signoff_settings(tenant,0,jsonb_build_object('permissions',policy));
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  direct:=public.report_maintenance(plane,gen_random_uuid(),today-6,'KOPF','Expired with watch');
  report:=public.report_maintenance(plane,gen_random_uuid(),today-2,'KOPF','Needs inspector');
  select to_jsonb(a) into before_plane from public.aircraft a where id=plane;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  versions:=array[(public.maintenance_signoff_options(direct)#>>'{versions,0}')::uuid];
  begin
    perform public.sign_maintenance_action(direct,versions,'resolve_dmi',today,'No DMI',license_id,license_rev,true,mark,'[]');
    raise exception 'Resolved an open discrepancy';
  exception when invalid_parameter_value or insufficient_privilege then null; end;
  perform public.sign_maintenance_action(direct,versions,'watch',today-4,'Monitor',license_id,license_rev,true,mark,'[]');

  -- Historical signed fixtures exercise expiry without changing the database clock.
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  foreach target in array array[direct,report] loop
    insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
      values(target,'defer',pilot,'QA Pilot','pilot') returning id into action_id;
    insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,category,due_date,fields,signature)
      values(target,action_id,1,'Deferred item',pilot,'original','A',case when target=direct then today-1 else today+2 end,
        jsonb_build_object('executionDate',case when target=direct then today-3 else today-1 end,
          'signoff','fc_deferral','mel','QA MEL','transfer','QA TX'),
        jsonb_build_object('signer',pilot,'name','QA Pilot','role','pilot','license','TEST','signed_at',today-1,
          'points',jsonb_set(mark,'{1,x}',case when target=direct then '41'::jsonb else '42'::jsonb end)));
  end loop;
  select array_agg(c.version_id order by c.action_id) into versions from private.maintenance_current c where c.entry_id=direct;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  if to_regclass('auth.local_migrations') is null then
    set local role authenticated;
    if public.maintenance_signoff_options(direct) is not null or public.maintenance_logbooks(plane) @> '[{"canResolveDmi":true}]'
      then raise exception 'Hosted resolution available'; end if;
    begin
      perform public.sign_maintenance_action(direct,versions,'resolve_dmi',today,'Blocked',license_id,license_rev,true,mark,'[]');
      raise exception 'Hosted resolution accepted';
    exception when insufficient_privilege then null; end;
    return;
  end if;
  insert into private.maintenance_release_authority values(tech,plane);
  set local role authenticated;
  if public.maintenance_release_options(direct) is not null or public.maintenance_release_options(report) is not null
    then raise exception 'Active DMI allowed release'; end if;
  foreach actor in array array[pilot,outsider,chief] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.maintenance_signoff_options(direct) is not null or public.maintenance_logbooks(plane) @> '[{"canResolveDmi":true}]'
      then raise exception 'Unauthorized choices'; end if;
    begin
      perform public.sign_maintenance_action(direct,versions,'resolve_dmi',today,'Denied',license_id,license_rev,true,mark,'[]');
      raise exception 'Unauthorized signature';
    exception when insufficient_privilege or serialization_failure then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  log:=public.maintenance_signoff_options(direct);
  if log is null or log#>>'{deferral,mel}' is distinct from 'QA MEL' or (log->>'earliest')::date<>today-3
    or log->'versions'<>to_jsonb(versions) or log->'choices' @> '[{"operation":"watch"}]'
    or not (log->'choices' @> '[{"operation":"corrective"}]') then raise exception 'Wrong DMI options %',log; end if;
  original:=public.maintenance_corrections(direct)#>'{actions,0}';
  foreach wrong in array array['watch','corrective','resolve_watch','release'] loop
    begin
      perform public.sign_maintenance_action(direct,versions,wrong,today,'Bypass',license_id,license_rev,true,mark,'[]');
      raise exception 'Incorrect action %',wrong;
    exception when invalid_parameter_value then null; end;
  end loop;
  begin
    perform public.sign_maintenance_action(direct,versions,'resolve_dmi',today-4,'Early',license_id,license_rev,true,mark,'[]');
    raise exception 'Predates deferral';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.sign_maintenance_action(direct,versions[1:2],'resolve_dmi',today,'Stale',license_id,license_rev,true,mark,'[]');
    raise exception 'Stale submission';
  exception when serialization_failure then null; end;
  begin
    perform public.sign_maintenance_action(direct,versions,'resolve_dmi',today,'Reused',license_id,license_rev,true,mark,'[]');
    raise exception 'Reused signature';
  exception when sqlstate 'J1202' then null; end;
  result:=public.sign_maintenance_action(direct,versions,'resolve_dmi',today,'Fixed',license_id,license_rev,true,
    jsonb_set(mark,'{1,x}','52'),files);
  if public.maintenance_release_options(direct) is not null then raise exception 'Independent watch allowed release'; end if;
  log:=public.maintenance_corrections(direct);
  evidence:=(log#>>'{actions,0,attachments,0,id}')::uuid;
  if log#>>'{actions,0,kind}' is distinct from 'resolve_dmi' or log#>'{actions,1}' is distinct from original
    or public.maintenance_attachment(evidence) is distinct from files->0 or public.maintenance_signoff_options(direct) is not null
    or not (public.maintenance_logbooks(plane) @> jsonb_build_array(jsonb_build_object('id',direct,'status','Closed',
      'mwi',true,'dmi',false,'due',null,'canResolveDmi',false,'canSignoff',false))) then raise exception 'Bad resolution %',log; end if;
  begin
    perform public.sign_maintenance_action(direct,versions,'resolve_dmi',today,'Duplicate',license_id,license_rev,true,
      jsonb_set(mark,'{1,x}','53'),'[]');
    raise exception 'Resolved twice';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.maintenance_attachment(evidence) is not null then raise exception 'Evidence leaked'; end if;

  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.save_maintenance_signoff_settings(tenant,1,jsonb_build_object('permissions',policy||
    '[{"operation":"corrective","scope":"required"},{"operation":"corrective","type":"A&P","scope":"inspector"}]'::jsonb));
  perform set_config('request.jwt.claim.sub',tech::text,true);
  log:=public.maintenance_signoff_options(report);
  versions:=array(select jsonb_array_elements_text(log->'versions')::uuid);
  begin
    perform public.sign_maintenance_action(report,versions,'resolve_dmi',today,'Bypass',license_id,license_rev,true,mark,files);
    raise exception 'Mandatory inspection bypassed';
  exception when insufficient_privilege then null; end;
  result:=public.request_maintenance_inspection(report,versions,'resolve_dmi',today,'Inspect',license_id,license_rev,
    false,jsonb_set(mark,'{1,x}','55'),bundle,admin);
  if public.maintenance_signoff_options(report) is not null or not (public.maintenance_logbooks(plane) @>
    '[{"status":"Closed","dmi":true,"inspection":"Awaiting inspection","canResolveDmi":false}]')
    then raise exception 'Pending work published'; end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  if public.maintenance_inspection_history(report)#>'{0,parts}' is distinct from parts
    or public.maintenance_inspection_history(report)#>>'{0,attachments,0,partIndex}' is distinct from '0'
    or public.maintenance_corrections(report) @> '{"actions":[{"parts":[{"serialOff":"011"}]}]}'
    then raise exception 'Wrong inspection parts'; end if;
  if public.maintenance_inspection_history(report)#>'{0,deferral}' is distinct from log->'deferral'
    then raise exception 'Missing deferral context'; end if;
  perform public.review_maintenance_inspection(report,result,false,'Test again',null,null,null);
  if public.maintenance_signoff_options(report) is not null then raise exception 'Another technician took over'; end if;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  log:=public.maintenance_signoff_options(report);
  if log#>'{returned,parts}' is distinct from parts or log#>>'{returned,reason}' is distinct from 'Test again' or not (public.maintenance_logbooks(plane) @>
    '[{"status":"Closed","dmi":true,"inspection":"Returned","canResolveDmi":true}]')
    then raise exception 'Return lost DMI'; end if;
  versions:=array(select jsonb_array_elements_text(log->'versions')::uuid);
  result:=public.request_maintenance_inspection(report,versions,'resolve_dmi',today,'Revised',license_id,license_rev,
    false,jsonb_set(mark,'{1,x}','56'),jsonb_set(bundle,'{parts,0,serialOn}','"013"'),admin);
  perform set_config('request.jwt.claim.sub',chief::text,true);
  if not (public.maintenance_logbooks(plane) @> '[{"canReassign":true,"dmi":true}]') then raise exception 'Cannot reassign'; end if;
  perform public.reassign_maintenance_inspection(report,result,0,backup,'Shift change');
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform public.review_maintenance_inspection(report,result,true,null,foreign_license,foreign_rev,mark,1);
    raise exception 'Previous inspector approved';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',backup::text,true);
  if not (public.maintenance_logbooks(plane) @> '[{"canInspect":true,"dmi":true}]') then raise exception 'Cannot inspect'; end if;
  reset role;
  begin
    delete from private.technician_aircraft where user_id=tech;
    set local role authenticated;
    perform public.review_maintenance_inspection(report,result,true,null,backup_license,backup_revision,mark,1);
    raise exception 'Revoked technician approved';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform public.review_maintenance_inspection(report,result,true,null,backup_license,backup_revision,mark,1);
  log:=public.maintenance_corrections(report);
  if log#>>'{actions,0,parts,0,serialOn}' is distinct from '013'
    or log#>>'{actions,0,attachments,0,partIndex}' is distinct from '0'
    or public.maintenance_document(report,result)#>>'{actions,2,parts,0,serialOn}' is distinct from '013'
    then raise exception 'Inspection lost parts'; end if;
  if not (log->'actions' @> '[{"kind":"resolve_dmi","inspector":true,"detail":"Revised"}]')
    or public.maintenance_logbooks(plane) @> '[{"dmi":true}]' or jsonb_array_length(log->'actions')<>2
    or public.maintenance_attachment((log#>>'{actions,0,attachments,0,id}')::uuid) is distinct from files->0
    then raise exception 'Wrong approval %',log; end if;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  if public.maintenance_release_options(report)->>'work' is distinct from result::text
    then raise exception 'Resolved and inspected DMI missing release option'; end if;
  reset role;
  if before_plane is distinct from (select to_jsonb(a) from public.aircraft a where id=plane)
    or exists(select from private.maintenance_actions where entry_id in (report,direct) and kind='release')
    then raise exception 'Aircraft or release changed'; end if;
end;
$$;
rollback;
