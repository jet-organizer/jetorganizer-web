-- JET-12. Exercise original single-signer actions, evidence and correction interoperability.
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
  row_data jsonb;
  mark jsonb:='[{"x":1,"y":1,"start":true},{"x":32,"y":50},{"x":74,"y":72}]';
  files jsonb:='[{"name":"qa.pdf","mime":"application/pdf","data":"JVBERi0xLjQ="}]';
  parts jsonb:='[{"partOff":"L-1","serialOff":"001","partOn":"L-2","serialOn":"002","tool":"No","due":"2026-12-29"},
    {"partOff":"L-3","serialOff":"003","partOn":"L-4","serialOn":"004","tool":"T-45","due":"2027-01-01"}]';
  bundle jsonb:=jsonb_build_object('parts',parts,'files',files||jsonb_build_array((files->0)||'{"partIndex":1}'::jsonb));
  invalid jsonb;
  wrong text;
  permissions jsonb:='[{"type":"A&P","operation":"watch"},{"type":"A&P","operation":"resolve_watch"},
    {"type":"A&P","operation":"corrective"}]';
begin
  insert into public.accounts(id,account_name) values(tenant,'Signoff tests'),(other,'Other');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Test owner');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[tech,pilot,admin,outsider,chief]) id;
  insert into public.users(id,user_type,account_id,full_name) values
    (tech,'account',tenant,'QA Technician'),(pilot,'account',tenant,'QA Pilot'),
    (admin,'account',tenant,'QA Admin'),(outsider,'account',other,'Other technician'),(chief,'account',tenant,'QA Chief');
  insert into public.user_roles(user_id,role_code) values(tech,'technician'),(pilot,'pilot'),
    (admin,'admin'),(admin,'technician'),(outsider,'superadmin'),(outsider,'technician'),(chief,'superadmin');
  insert into public.aircraft(id,registration,aircraft_type,aircraft_owner_id,account_id,created_by,
    fuel_unit,fuel_on_board,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,
    maintenance_logbook_starting_number,airframe_total_seconds,airframe_landings,next_maintenance_date)
    values(plane,'QA-SIGN','AT45',owner,tenant,admin,'LB',3000,'qa@example.invalid','TEST',true,
      'FLT',43,'MNT',81,362820,72,today+30);
  insert into private.technician_aircraft(user_id,aircraft_id) values(tech,plane);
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
  set local role anon;
  begin
    perform public.maintenance_signoff_options(report);
    raise exception 'Anonymous signoff';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  log:=public.maintenance_signoff_options(report);
  if log->'choices'<>'[]' then raise exception 'Implicit signing authority'; end if;
  original:=array[(log#>>'{versions,0}')::uuid];
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'Test',license_id,license_rev,true,mark,files);
    raise exception 'No policy';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.save_maintenance_signoff_settings(tenant,0,permissions);
  foreach actor in array array[pilot,admin,outsider] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.maintenance_signoff_options(report) is not null or public.maintenance_logbooks(plane) @> '[{"canSignoff":true}]'
      then raise exception 'Unauthorized read'; end if;
    begin
      perform public.sign_maintenance_action(report,original,'watch',today,'Test',license_id,license_rev,true,mark,files);
      raise exception 'Unauthorized action';
    exception when insufficient_privilege or serialization_failure then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  log:=public.maintenance_signoff_options(report);
  if jsonb_array_length(log->'choices')<>2 or log::text like '%EXPIRED%' or log::text like '%TEST-2%'
    or not (public.maintenance_logbooks(plane) @> '[{"canSignoff":true}]') then raise exception 'Invalid options %',log; end if;
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'No corrective work',license_id,license_rev,true,mark,bundle);
    raise exception 'Watch accepted parts';
  exception when invalid_parameter_value then null; end;
  foreach wrong in array array['resolve_watch','release','defer','void'] loop
    begin
      perform public.sign_maintenance_action(report,original,wrong,today,'Test',license_id,license_rev,true,mark,files);
      raise exception 'Unsupported action %',wrong;
    exception when invalid_parameter_value then null; end;
  end loop;
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'Test',foreign_license,foreign_rev,true,mark,files);
    raise exception 'Other license';
  exception when insufficient_privilege then null; end;
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'Test',license_id,gen_random_uuid(),true,mark,files);
    raise exception 'Stale credential';
  exception when insufficient_privilege then null; end;
  begin
    perform public.sign_maintenance_action(report,original,'watch',today+1,'Test',license_id,license_rev,true,mark,files);
    raise exception 'Future date';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'Test',license_id,license_rev,false,mark,files);
    raise exception 'Missing confirmation';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'Test',license_id,license_rev,true,'[]',files);
    raise exception 'Empty signature';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'Test',license_id,license_rev,true,mark,
      jsonb_set(files,'{0,data}','"YWJj"'));
    raise exception 'Invalid evidence';
  exception when check_violation then null; end;
  if public.maintenance_signoff_options(report) is distinct from log then raise exception 'Partial write'; end if;
  first_watch:=public.sign_maintenance_action(report,original,'watch',today-1,'Monitor',license_id,license_rev,true,mark,files);
  log:=public.maintenance_signoff_options(report);
  versions:=array_append(original,first_watch);
  if log->'versions'<>to_jsonb(versions) or log#>>'{watches,0,detail}'<>'Monitor' then raise exception 'Missing watch'; end if;
  begin
    perform public.sign_maintenance_action(report,original,'watch',today,'Retry',license_id,license_rev,true,mark,files);
    raise exception 'Duplicate save';
  exception when serialization_failure then null; end;
  begin
    perform public.sign_maintenance_action(report,versions,'corrective',today,'Wrong action',license_id,license_rev,true,mark,files);
    raise exception 'Bypassed watch resolution';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.sign_maintenance_action(report,versions,'resolve_watch',today-2,'Earlier',license_id,license_rev,true,mark,files);
    raise exception 'Before watch';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.sign_maintenance_action(report,versions,'resolve_watch',today,'Reused',license_id,license_rev,true,mark,'[]');
    raise exception 'Copied mark';
  exception when sqlstate 'J1202' then null; end;
  log:=public.maintenance_corrections(report);
  evidence:=(log#>>'{actions,0,attachments,0,id}')::uuid;
  if public.maintenance_attachment(evidence) is distinct from files->0 or log::text like '%points%'
    or log::text like '%TEST-1%' then raise exception 'Wrong evidence'; end if;
  correction:=public.request_maintenance_correction(report,first_watch,(log->>'latest')::bigint,
    'Updated watch','QA correction',jsonb_set(mark,'{1,x}','46'));
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.review_maintenance_correction(report,correction,true,null);
  perform set_config('request.jwt.claim.sub',tech::text,true);
  begin
    perform public.sign_maintenance_action(report,versions,'resolve_watch',today,'Stale',license_id,license_rev,true,
      jsonb_set(mark,'{1,x}','47'),'[]');
    raise exception 'Stale after approved correction';
  exception when serialization_failure then null; end;
  versions:=array_append(original,correction);
  result:=public.sign_maintenance_action(report,versions,'watch',today,'Follow up',license_id,license_rev,true,
    jsonb_set(mark,'{1,x}','47'),'[]');
  versions:=array_append(versions,result);
  summary:=public.maintenance_logbooks(plane);
  if not (summary @> '[{"status":"Open","mwi":true,"signed":true,"canEdit":false}]')
    or jsonb_array_length(public.maintenance_signoff_options(report)->'watches')<>2 then raise exception 'Watch count'; end if;
  perform public.sign_maintenance_action(report,versions,'resolve_watch',today,'Resolved',license_id,license_rev,true,
    jsonb_set(mark,'{1,x}','48'),bundle);
  if public.maintenance_corrections(report)#>'{actions,0,parts}' is distinct from parts then raise exception 'Lost resolution parts'; end if;
  if public.maintenance_signoff_options(report) is not null then raise exception 'Closed still actionable'; end if;
  log:=public.maintenance_corrections(report);
  if jsonb_array_length(log->'actions')<>3 or log#>>'{actions,0,signoff}'<>'resolve_watch'
    or log#>>'{actions,2,detail}'<>'Updated watch' or (log#>>'{actions,2,attachments,0,id}')::uuid<>evidence
    then raise exception 'Lost history %',log; end if;
  versions:=array[(public.maintenance_signoff_options(direct)#>>'{versions,0}')::uuid];
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.save_maintenance_signoff_settings(tenant,1,permissions-2);
  perform set_config('request.jwt.claim.sub',tech::text,true);
  if public.maintenance_signoff_options(direct)->'choices' @> '[{"operation":"corrective"}]'
    or public.maintenance_corrections(report) is distinct from log or public.maintenance_attachment(evidence) is distinct from files->0
    then raise exception 'Revocation changed signed work or left a revoked option'; end if;
  begin
    perform public.sign_maintenance_action(direct,versions,'corrective',today,'Revoked',license_id,license_rev,true,
      jsonb_set(mark,'{1,x}','51'),'[]');
    raise exception 'Stale form ignored revoked permission';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.save_maintenance_signoff_settings(tenant,2,permissions);
  perform set_config('request.jwt.claim.sub',tech::text,true);
  foreach invalid in array array[
    bundle #- '{parts,0,serialOn}', jsonb_set(bundle,'{parts,1,partOff}','"  "'),
    jsonb_set(bundle,'{parts,1,due}','"2026-02-29"'), jsonb_set(bundle,'{parts,1,tool}','false'),
    jsonb_set(bundle,'{parts,0,signer}','"forged"'), jsonb_set(bundle,'{files,1,partIndex}','2'),
    jsonb_set(bundle,'{files,1,partIndex}','-1'), jsonb_set(bundle,'{files,1,partIndex}','null'),
    bundle->'files', bundle-'parts'
  ] loop
    begin
      perform public.sign_maintenance_action(direct,versions,'corrective',today,'Invalid',license_id,license_rev,true,
        jsonb_set(mark,'{1,x}','51'),invalid);
      raise exception 'Malformed bundle accepted %',invalid;
    exception when invalid_parameter_value then null; end;
  end loop;
  result:=public.sign_maintenance_action(direct,versions,'corrective',today,'Direct closure',license_id,license_rev,true,
    jsonb_set(mark,'{1,x}','51'),bundle);
  log:=public.maintenance_corrections(direct);
  select (f->>'id')::uuid into strict evidence from jsonb_array_elements(log#>'{actions,0,attachments}') f where f->>'partIndex'='1';
  if log#>'{actions,0,parts}' is distinct from parts or jsonb_array_length(log#>'{actions,0,attachments}')<>2
    or public.maintenance_attachment(evidence) is distinct from files->0
    or public.maintenance_document(direct,result)#>'{actions,1,parts}' is distinct from parts
    or public.maintenance_document(direct,versions[1])::text like '%T-45%'
    or public.maintenance_document(direct,result)::text like '%JVBER%'
    then raise exception 'Misplaced part or file %',log; end if;
  correction:=public.request_maintenance_correction(direct,result,(log->>'latest')::bigint,
    'New wording','Details only',jsonb_set(mark,'{1,x}','53'));
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.review_maintenance_correction(direct,correction,true,null);
  log:=public.maintenance_corrections(direct);
  if log#>'{actions,0,parts}' is distinct from parts
    or not (log#>'{actions,0,attachments}' @> jsonb_build_array(jsonb_build_object('id',evidence,'partIndex',1)))
    or public.maintenance_document(direct,correction)#>'{actions,1,parts}' is distinct from parts
    or public.maintenance_document(direct,result)#>>'{actions,1,detail}' is distinct from 'Direct closure'
    then raise exception 'Correction changed evidence'; end if;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  for row_data in select value from jsonb_array_elements(public.maintenance_logbooks(plane)) loop
    if not (row_data @> '{"status":"Closed","mwi":false,"dmi":false,"canEdit":false,"canSignoff":false}')
      then raise exception 'Unexpected status %',row_data; end if;
  end loop;
  reset role;
  delete from private.technician_aircraft where user_id=tech;
  set local role authenticated;
  if public.maintenance_attachment(evidence) is not null or public.maintenance_corrections(report) is not null
    then raise exception 'Evidence after revocation'; end if;
  reset role;
  if exists(select from private.maintenance_actions where entry_id in (report,direct) and kind='release')
    or not exists(select from public.aircraft where id=plane and maintenance_logbook_starting_number=83
      and aircraft_logbook_starting_number=43 and fuel_on_board=3000 and airframe_landings=72
      and next_maintenance_date=today+30) then raise exception 'Unexpected release or posting'; end if;
end;
$$;
rollback;
