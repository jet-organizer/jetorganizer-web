-- JET-12. Exercise dual signatures, return and resubmission through authenticated RPCs.
begin;
do $$
declare
  tenant uuid:=gen_random_uuid();
  owner uuid:=gen_random_uuid();
  plane uuid:=gen_random_uuid();
  tech uuid:=gen_random_uuid();
  pilot uuid:=gen_random_uuid();
  admin uuid:=gen_random_uuid();
  chief uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid();
  backup uuid:=gen_random_uuid();
  backup_license uuid;
  backup_revision uuid;
  frozen jsonb;
  actor uuid;
  today date:=(now() at time zone 'UTC')::date;
  report uuid;
  direct uuid;
  license_id uuid;
  license_rev uuid;
  foreign_license uuid;
  foreign_rev uuid;
  versions uuid[];
  original uuid[];
  first_watch uuid;
  correction uuid;
  evidence uuid;
  result uuid;
  summary jsonb;
  log jsonb;
  mark jsonb:='[{"x":1,"y":1,"start":true},{"x":32,"y":50},{"x":74,"y":72}]';
  files jsonb:='[{"name":"qa.pdf","mime":"application/pdf","data":"JVBERi0xLjQ="}]';
  details jsonb:=jsonb_build_object('first','QA','last','Inspector','phone','+12025550147','status','active',
    'codes',array['technician','admin'],'technicianAircraft',array[plane],'inspectorAircraft',array[plane]);
  inspect jsonb:='[{"operation":"watch","scope":"required"},{"operation":"watch","type":"A&P","scope":"inspector"},
    {"operation":"resolve_watch","type":"A&P","scope":"inspector"},{"operation":"corrective","type":"A&P","scope":"inspector"}]';
  rev uuid;
  permissions jsonb:='[{"type":"A&P","operation":"watch"},{"type":"A&P","operation":"resolve_watch"},
    {"type":"A&P","operation":"corrective"}]';
begin
  insert into public.accounts(id,account_name) values(tenant,'Signoff tests'),(other,'Other');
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
    values(plane,'QA-INSP','AT45',owner,tenant,admin,'LB',3000,'qa@example.invalid','TEST',true,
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
  insert into private.crew_records(member,kind,issued,expires,details) values
    (tech,'license',today-4,today-1,'{"licenseType":"A&P","number":"EXPIRED","authority":"QA"}'),
    (tech,'license',today-4,null,'{"licenseType":"ATP","number":"OTHER","authority":"QA"}');
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  report:=public.report_maintenance(plane,gen_random_uuid(),today-2,'KOPF','Watch report');
  direct:=public.report_maintenance(plane,gen_random_uuid(),today-1,'KOPF','Direct report');
  select revision into rev from public.users where id=admin;
  set local role anon;
  begin
    perform public.maintenance_inspection_history(report);
    raise exception 'Anonymous history';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  begin
    perform 1 from private.maintenance_inspections;
    raise exception 'Direct inspection access';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform public.change_directory_user(admin,rev,details,false);
    raise exception 'Admin self-authorized';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  begin
    perform public.change_directory_user(admin,rev,details||'{"technicianAircraft":[]}',false);
    raise exception 'Inspector without technician assignment';
  exception when sqlstate 'J1802' then null; end;
  perform public.change_directory_user(admin,rev,details,false);
  if not exists(select from jsonb_array_elements(public.user_directory()->'rows') u
    where u->>'id'=admin::text and u->'inspectorAircraft'=to_jsonb(array[plane])) then raise exception 'Missing assignment'; end if;
  begin
    perform public.save_maintenance_signoff_settings(tenant,0,
      '{"permissions":[{"scope":"inspector","type":"ATP","operation":"watch"}]}');
    raise exception 'Unsupported inspector license';
  exception when invalid_parameter_value then null; end;
  log:=public.save_maintenance_signoff_settings(tenant,0,jsonb_build_object('permissions',permissions||inspect));
  if not (log->'policy' @> inspect) or not (log#>'{history,0,policy}' @> inspect)
    then raise exception 'Missing policy history %',log; end if;
  perform public.save_maintenance_signoff_settings(tenant,1,permissions);
  perform set_config('request.jwt.claim.sub',tech::text,true);
  log:=public.maintenance_signoff_options(report);
  if not (log->'required' ? 'watch') or not (log->'inspectors' @> jsonb_build_array(jsonb_build_object('id',admin)))
    or log::text like '%TEST-2%' then raise exception 'Inspector options %',log; end if;
  original:=array[(log#>>'{versions,0}')::uuid];
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'Monitor',license_id,license_rev,true,mark,files);
    raise exception 'Bypassed mandatory inspection';
  exception when insufficient_privilege then null; end;
  foreach actor in array array[tech,chief,pilot,outsider] loop
    begin
      perform public.request_maintenance_inspection(report,original,'watch',today,'Monitor',license_id,license_rev,false,mark,files,actor);
      raise exception 'Invalid inspector';
    exception when insufficient_privilege then null; end;
  end loop;
  result:=public.request_maintenance_inspection(report,original,'watch',today,'Monitor',license_id,license_rev,false,mark,files,admin);
  summary:=public.maintenance_logbooks(plane);
  if not (summary @> '[{"inspection":"Awaiting inspection","status":"Open","mwi":false,"canEdit":false,"canSignoff":false}]')
    or public.maintenance_signoff_options(report) is not null then raise exception 'Pending published %',summary; end if;
  begin
    perform public.sign_maintenance_action(report,original,'corrective',today,'Bypass',license_id,license_rev,true,mark,files);
    raise exception 'Concurrent action';
  exception when serialization_failure then null; end;
  log:=public.maintenance_inspection_history(report);
  evidence:=(log#>>'{0,attachments,0,id}')::uuid;
  if public.maintenance_attachment(evidence) is distinct from files->0 or log::text like '%points%'
    or log#>'{0,licenses}'<>'[]' then raise exception 'Evidence exposure'; end if;
  foreach actor in array array[tech,pilot,chief,outsider] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if actor in (pilot,outsider) and (public.maintenance_inspection_history(report)<>'[]'
      or public.maintenance_attachment(evidence) is not null) then raise exception 'Private evidence leaked'; end if;
    begin
      perform public.review_maintenance_inspection(report,result,false,'Return',null,null,null);
      raise exception 'Wrong reviewer';
    exception when insufficient_privilege then null; end;
  end loop;
  -- The picker and mutation independently check manager scope and live eligibility.
  foreach actor in array array[tech,pilot,backup,outsider] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.maintenance_inspection_history(report)#>>'{0,replacements}' is not null
      or public.maintenance_logbooks(plane) @> '[{"canReassign":true}]' then raise exception 'Manager data leaked'; end if;
    begin
      perform public.reassign_maintenance_inspection(report,result,0,backup,'Coverage');
      raise exception 'Unauthorized reassignment';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  log:=public.maintenance_inspection_history(report);
  if log#>'{0,replacements}' is distinct from jsonb_build_array(jsonb_build_object('id',backup,'name','QA Backup'))
    or not (public.maintenance_logbooks(plane) @> '[{"canReassign":true}]') then raise exception 'Picker %',log; end if;
  foreach actor in array array[tech,admin,pilot,outsider] loop
    begin
      perform public.reassign_maintenance_inspection(report,result,0,actor,'Coverage');
      raise exception 'Invalid replacement';
    exception when insufficient_privilege then null; end;
  end loop;
  begin
    perform public.reassign_maintenance_inspection(report,result,0,backup,E' \t ');
    raise exception 'Missing reason';
  exception when invalid_parameter_value then null; end;
  reset role;
  select signature into frozen from private.maintenance_inspections where id=result;
  begin
    update private.crew_records set expires=today-1 where id=backup_license;
    set local role authenticated;
    perform public.reassign_maintenance_inspection(report,result,0,backup,'Expired');
    raise exception 'Expired replacement';
  exception when insufficient_privilege then null; end;
  delete from private.inspector_aircraft where user_id=admin;
  set local role authenticated;
  perform public.reassign_maintenance_inspection(report,result,0,backup,'  Shift change  ');
  begin
    perform public.reassign_maintenance_inspection(report,result,0,backup,'Stale');
    raise exception 'Stale reassignment';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform public.review_maintenance_inspection(report,result,false,'Wrong reviewer',null,null,null,1);
    raise exception 'Prior inspector returned after reassignment';
  exception when insufficient_privilege then null; end;
  reset role;
  insert into private.inspector_aircraft(user_id,aircraft_id) values(admin,plane);
  set local role authenticated;
  begin
    perform public.reassign_maintenance_inspection(report,result,1,admin,'Self');
    raise exception 'Manager self-assigned';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',backup::text,true);
  if public.maintenance_attachment(evidence) is distinct from files->0
    or public.maintenance_inspection_history(report)#>>'{0,canReview}' is distinct from 'true'
    then raise exception 'Replacement cannot review'; end if;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.reassign_maintenance_inspection(report,result,1,admin,'Back on duty');
  perform set_config('request.jwt.claim.sub',backup::text,true);
  if public.maintenance_attachment(evidence) is not null or public.maintenance_inspection_history(report)<>'[]'
    then raise exception 'Previous inspector retained access'; end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform public.review_maintenance_inspection(report,result,false,'Stale tab',null,null,null);
    raise exception 'ABA reassignment bypass';
  exception when serialization_failure then null; end;
  begin
    perform private.review_maintenance_inspection(report,result,false,'Bypass',null,null,null);
    raise exception 'Unversioned access';
  exception when insufficient_privilege then null; end;
  log:=public.maintenance_inspection_history(report);
  if log#>>'{0,reassignments,0,reason}' is distinct from 'Shift change'
    or log#>>'{0,reassignments,1,from}' is distinct from 'QA Backup'
    or log#>>'{0,reassignments,1,actor}' is distinct from 'QA Chief'
    or log#>>'{0,assignmentRevision}' is distinct from '2' then raise exception 'Missing history %',log; end if;
  reset role;
  if frozen is distinct from (select signature from private.maintenance_inspections where id=result)
    then raise exception 'Signature changed'; end if;
  begin
    delete from private.inspection_reassignments where inspection_id=result;
    raise exception 'History deleted';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  if log#>>'{0,licenses,0,id}' is distinct from foreign_license::text or log#>>'{0,canReview}'<>'true'
    or public.maintenance_attachment(evidence) is distinct from files->0 then raise exception 'Missing review %',log; end if;
  begin
    perform public.review_maintenance_inspection(report,result,false,' ',null,null,null,2);
    raise exception 'Blank return';
  exception when invalid_parameter_value then null; end;
  perform public.review_maintenance_inspection(report,result,false,'Check light',null,null,null,2);
  begin
    perform public.reassign_maintenance_inspection(report,result,2,backup,'Too late');
    raise exception 'Reassigned returned request';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  versions:=array_append(original,result);
  if public.maintenance_signoff_options(report)#>>'{returned,reason}' is distinct from 'Check light'
    then raise exception 'Missing return'; end if;
  begin
    perform public.request_maintenance_inspection(report,versions,'watch',today,'Retry',license_id,license_rev,false,mark,files,admin);
    raise exception 'Reused technician signature';
  exception when sqlstate 'J1202' then null; end;
  first_watch:=public.request_maintenance_inspection(report,versions,'watch',today,'Rechecked light',license_id,license_rev,
    false,jsonb_set(mark,'{1,x}','40'),files,admin);
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform public.review_maintenance_inspection(report,first_watch,true,null,foreign_license,foreign_rev,jsonb_set(mark,'{1,x}','40'));
    raise exception 'Copied first signature';
  exception when sqlstate 'J1202' then null; end;
  begin
    perform public.review_maintenance_inspection(report,first_watch,true,null,foreign_license,gen_random_uuid(),mark);
    raise exception 'Stale inspector document';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.save_maintenance_signoff_settings(tenant,1,jsonb_build_object('permissions',permissions));
  perform set_config('request.jwt.claim.sub',admin::text,true);
  begin
    perform public.review_maintenance_inspection(report,first_watch,true,null,foreign_license,foreign_rev,mark);
    raise exception 'Inspector permission revoked';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.save_maintenance_signoff_settings(tenant,2,jsonb_build_object('permissions',permissions||inspect));
  reset role;
  begin
    update private.crew_records set revision=gen_random_uuid() where id=license_id;
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',admin::text,true);
    perform public.review_maintenance_inspection(report,first_watch,true,null,foreign_license,foreign_rev,mark);
    raise exception 'Changed technician document';
  exception when insufficient_privilege then null; end;
  begin
    delete from private.inspector_aircraft where user_id=admin;
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',admin::text,true);
    perform public.review_maintenance_inspection(report,first_watch,true,null,foreign_license,foreign_rev,mark);
    raise exception 'Revoked inspector assignment';
  exception when insufficient_privilege then null; end;
  begin
    delete from private.technician_aircraft where user_id=tech;
    set local role authenticated;
    perform set_config('request.jwt.claim.sub',admin::text,true);
    perform public.review_maintenance_inspection(report,first_watch,true,null,foreign_license,foreign_rev,mark);
    raise exception 'Revoked technician assignment';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.review_maintenance_inspection(report,first_watch,true,null,foreign_license,foreign_rev,mark);
  begin
    perform public.review_maintenance_inspection(report,first_watch,true,null,foreign_license,foreign_rev,mark);
    raise exception 'Repeated approval';
  exception when serialization_failure then null; end;
  if not (public.maintenance_logbooks(plane) @> '[{"status":"Open","mwi":true,"signed":true}]')
    or jsonb_array_length(public.maintenance_inspection_history(report))<>2 then raise exception 'Missing watch'; end if;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  log:=public.maintenance_corrections(report);
  if log#>>'{actions,0,inspectorName}' is distinct from 'QA Inspector'
    or public.maintenance_attachment((log#>>'{actions,0,attachments,0,id}')::uuid) is distinct from files->0
    then raise exception 'Missing signed evidence %',log; end if;
  correction:=public.request_maintenance_correction(report,first_watch,(log->>'latest')::bigint,
    'Updated work','Correction',jsonb_set(mark,'{1,x}','45'));
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.inspect_maintenance_correction(report,correction,jsonb_set(mark,'{1,x}','46'));
  begin
    perform public.review_maintenance_correction(report,correction,true,null);
    raise exception 'Inspector approved own correction';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.review_maintenance_correction(report,correction,true,null);
  perform set_config('request.jwt.claim.sub',tech::text,true);
  result:=public.request_maintenance_inspection(report,array_append(original,correction),'resolve_watch',today,'Resolved',
    license_id,license_rev,false,jsonb_set(mark,'{1,x}','51'),'[]',admin);
  if not (public.maintenance_logbooks(plane) @> '[{"status":"Open","mwi":true,"inspection":"Awaiting inspection"}]')
    then raise exception 'Early resolution'; end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.reassign_maintenance_inspection(report,result,0,backup,'New shift');
  if not (public.maintenance_logbooks(plane) @> '[{"status":"Open","mwi":true,"inspection":"Awaiting inspection"}]')
    then raise exception 'Reassignment changed watch'; end if;
  perform set_config('request.jwt.claim.sub',backup::text,true);
  perform public.review_maintenance_inspection(report,result,true,null,backup_license,backup_revision,jsonb_set(mark,'{1,x}','52'),1);
  perform set_config('request.jwt.claim.sub',chief::text,true);
  begin
    perform public.reassign_maintenance_inspection(report,result,1,admin,'Too late');
    raise exception 'Reassigned approved request';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  versions:=array[(public.maintenance_signoff_options(direct)#>>'{versions,0}')::uuid];
  result:=public.request_maintenance_inspection(direct,versions,'corrective',today,'Done',license_id,license_rev,
    false,jsonb_set(mark,'{1,x}','53'),'[]',admin);
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.review_maintenance_inspection(direct,result,true,null,foreign_license,foreign_rev,jsonb_set(mark,'{1,x}','54'));
  if exists(select from jsonb_array_elements(public.maintenance_logbooks(plane)) item
    where item->>'status'<>'Closed' or item->>'mwi'<>'false') then raise exception 'Incorrect close'; end if;
  reset role;
  delete from private.technician_aircraft where user_id=admin;
  if exists(select from private.inspector_aircraft where user_id=admin)
    or exists(select from private.maintenance_actions where entry_id in (report,direct) and kind='release')
    then raise exception 'Assignment or release'; end if;
end;
$$;
rollback;
