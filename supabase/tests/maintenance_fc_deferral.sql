-- JET-40. Isolated local test mode only. Exercise the real RPCs under authenticated.
begin;
do $$
declare
  tenant uuid:=gen_random_uuid(); owner uuid:=gen_random_uuid(); plane uuid:=gen_random_uuid();
  tech uuid:=gen_random_uuid(); pilot uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid();
  chief uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  today date:=(now() at time zone 'UTC')::date;
  report uuid; direct uuid; actor uuid; license_id uuid; license_rev uuid; evidence uuid;
  pilot_id uuid; pilot_rev uuid; versions uuid[]; log jsonb; payload jsonb; bad jsonb; before_plane jsonb;
  mark jsonb:='[{"x":1,"y":1,"start":true},{"x":32,"y":50},{"x":74,"y":72}]';
  files jsonb:='[{"name":"qa.pdf","mime":"application/pdf","data":"JVBERi0xLjQ="}]';
  correction uuid; result uuid;
begin
  if to_regclass('auth.local_migrations') is null then
    if has_function_privilege('authenticated','public.sign_fc_deferral(uuid,uuid[],jsonb,jsonb,jsonb)','execute')
      or has_function_privilege('authenticated','public.fc_deferral_options(uuid)','execute')
      then raise exception 'Hosted access must stay disabled'; end if;
    return;
  end if;
  insert into public.accounts(id,account_name) values(tenant,'FC tests'),(other,'Other');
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
    values(plane,'QA-FC','AT45',owner,tenant,admin,'LB',3000,'qa@example.invalid','TEST',true,
      'FLT',43,'MNT',81,362820,72,today+30);
  insert into private.technician_aircraft(user_id,aircraft_id) values(tech,plane);
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(pilot,'AT45');
  insert into private.pilot_aircraft(user_id,aircraft_id) values(pilot,plane);
  insert into private.crew_records(member,kind,issued,expires,details) values
    (tech,'license',today-4,today,'{"licenseType":"A&P","number":"TEST-1","authority":"QA"}')
    returning id,revision into license_id,license_rev;
  insert into private.crew_records(member,kind,issued,expires,details) values
    (pilot,'license',today-4,today,'{"licenseType":"Private","number":"TEST-2","authority":"QA"}')
    returning id,revision into pilot_id,pilot_rev;
  insert into private.crew_records(member,kind,issued,expires,details) values
    (pilot,'license',today-4,today-1,'{"licenseType":"ATP","number":"EXPIRED","authority":"QA"}'),
    (pilot,'license',today+1,null,'{"licenseType":"Commercial","number":"FUTURE","authority":"QA"}'),
    (pilot,'license',today-1,null,'{"licenseType":"CFI","number":"OTHER","authority":"QA"}'),
    (admin,'license',today-1,null,'{"licenseType":"A&P","number":"UNASSIGNED","authority":"QA"}');
  insert into private.maintenance_signoff_policy(account_id,operation,license_type) values(tenant,'watch','A&P');
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  report:=public.report_maintenance(plane,gen_random_uuid(),today-3,'KOPF','FC with watch');
  direct:=public.report_maintenance(plane,gen_random_uuid(),today-6,'KOPF','FC only');
  select to_jsonb(a) into before_plane from public.aircraft a where id=plane;
  set local role authenticated;
  versions:=array[(public.fc_deferral_options(report)#>>'{versions,0}')::uuid];
  payload:=jsonb_build_object('category','B','days',3,'due',today,'detail','Test','mel','QA MEL','transfer','QA transfer',
    'license',pilot_id,'licenseRevision',pilot_rev,'singleSignature',true,'guidance','internal',
    'advisorLicense',license_id,'advisorRevision',license_rev);
  foreach actor in array array[tech,admin,outsider,chief] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.fc_deferral_options(report) is not null then raise exception 'Unauthorized options'; end if;
    begin
      perform public.sign_fc_deferral(report,versions,payload,mark,files);
      raise exception 'Unauthorized deferral';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  perform public.sign_maintenance_action(report,versions,'watch',today-1,'Keep monitoring',license_id,license_rev,true,mark,'[]');
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  log:=public.fc_deferral_options(report);
  if log is null or jsonb_array_length(log->'licenses')<>1 or jsonb_array_length(log->'advisors')<>1
    or log#>>'{watches,0,detail}' is distinct from 'Keep monitoring' then raise exception 'Wrong choices %',log; end if;
  begin
    perform public.sign_fc_deferral(report,versions,payload,mark,files);
    raise exception 'Stale context';
  exception when serialization_failure then null; end;
  versions:=array_append(versions,(log#>>'{versions,1}')::uuid);
  foreach bad in array array['{"singleSignature":false}'::jsonb,'{"mel":" "}','{"transfer":""}','{"detail":null}',
    '{"category":"X"}','{"days":120}','{"due":"2099-01-01"}','{"advisorRevision":null}',
    '{"licenseRevision":null}','{"guidance":"external"}',jsonb_build_object('license',license_id)] loop
    begin
      perform public.sign_fc_deferral(report,versions,payload||bad,mark,files);
      raise exception 'Invalid input accepted %',bad;
    exception when invalid_parameter_value or insufficient_privilege then null; end;
  end loop;
  begin
    perform public.sign_fc_deferral(report,versions,payload,'[]',files);
    raise exception 'Empty signature';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.sign_fc_deferral(report,versions,payload,mark,jsonb_set(files,'{0,data}','"YWJj"'));
    raise exception 'Invalid file';
  exception when check_violation then null; end;
  if public.fc_deferral_options(report) is distinct from log then raise exception 'Partial write'; end if;
  -- Recheck grants and credentials after opening the form. Each failing subtransaction restores its fixture.
  reset role;
  begin
    delete from private.pilot_type_ratings where user_id=pilot;
    set local role authenticated;
    perform public.sign_fc_deferral(report,versions,payload,mark,files);
    raise exception 'Revoked rating accepted';
  exception when insufficient_privilege then null; end;
  begin
    delete from private.pilot_aircraft where user_id=pilot;
    set local role authenticated;
    perform public.sign_fc_deferral(report,versions,payload,mark,files);
    raise exception 'Revoked assignment accepted';
  exception when insufficient_privilege then null; end;
  begin
    delete from private.technician_aircraft where user_id=tech;
    set local role authenticated;
    perform public.sign_fc_deferral(report,versions,payload,mark,files);
    raise exception 'Revoked advisor accepted';
  exception when insufficient_privilege then null; end;
  begin
    update private.crew_records set expires=today-1 where id=pilot_id;
    set local role authenticated;
    perform public.sign_fc_deferral(report,versions,payload,mark,files);
    raise exception 'Expired pilot license accepted';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  result:=public.sign_fc_deferral(report,versions,payload,mark,files);
  if public.fc_deferral_options(report) is not null or not (public.maintenance_logbooks(plane) @>
    jsonb_build_array(jsonb_build_object('id',report,'status','Closed','dmi',true,'due',today,'mwi',true,'canEdit',false)))
    then raise exception 'Lost DMI or watch'; end if;
  log:=public.maintenance_corrections(report);
  evidence:=(log#>>'{actions,0,attachments,0,id}')::uuid;
  if public.maintenance_attachment(evidence) is distinct from files->0 or log::text like '%points%'
    or log#>>'{actions,0,deferral,advisor}' is distinct from 'QA Technician'
    or log#>>'{actions,0,deferral,mel}' is distinct from 'QA MEL' then raise exception 'Evidence mismatch %',log; end if;
  begin
    perform public.sign_fc_deferral(report,versions,payload,jsonb_set(mark,'{1,x}','50'),files);
    raise exception 'Repeated deferral';
  exception when serialization_failure then null; end;
  correction:=public.request_maintenance_correction(report,result,(log->>'latest')::bigint,
    'Updated reason','Test correction',jsonb_set(mark,'{1,x}','59'));
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.review_maintenance_correction(report,correction,true,null);
  if public.maintenance_corrections(report)#>'{actions,0,deferral}' is distinct from log#>'{actions,0,deferral}'
    then raise exception 'Deferral changed during correction'; end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.maintenance_attachment(evidence) is not null or public.maintenance_corrections(report) is not null
    then raise exception 'Cross-account read'; end if;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  versions:=array[(public.fc_deferral_options(direct)#>>'{versions,0}')::uuid];
  payload:=(payload-'advisorLicense'-'advisorRevision')||jsonb_build_object('guidance','external',
    'firstName','Test','lastName','Advisor','externalLicense','QA-123','category','A','days',8,'due',today+2);
  begin
    perform public.sign_fc_deferral(direct,versions,payload,mark,'[]');
    raise exception 'Reused signature';
  exception when sqlstate 'J1202' then null; end;
  begin
    perform public.sign_fc_deferral(direct,versions,payload||jsonb_build_object('days',5,'due',today-1),
      jsonb_set(mark,'{1,x}','63'),'[]');
    raise exception 'Expired deferral signed';
  exception when invalid_parameter_value then null; end;
  perform public.sign_fc_deferral(direct,versions,payload,jsonb_set(mark,'{1,x}','63'),'[]');
  if public.maintenance_corrections(direct)#>>'{actions,0,deferral,advisor}' is distinct from 'Test Advisor'
    then raise exception 'External guidance missing'; end if;
  reset role;
  if before_plane is distinct from (select to_jsonb(a) from public.aircraft a where id=plane)
    or exists(select from private.maintenance_actions where entry_id in (report,direct) and kind='release')
    then raise exception 'Unexpected change to aircraft or release'; end if;
end;
$$;
rollback;
