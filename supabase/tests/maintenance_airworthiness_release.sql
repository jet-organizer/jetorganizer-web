-- JET-44. Isolated release authority and immutable evidence.
begin;
do $$
declare
  tenant uuid:=gen_random_uuid(); owner uuid:=gen_random_uuid(); plane uuid:=gen_random_uuid();
  tech uuid:=gen_random_uuid(); pilot uuid:=gen_random_uuid(); admin uuid:=gen_random_uuid();
  chief uuid:=gen_random_uuid(); backup uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  today date:=(now() at time zone 'UTC')::date;
  license_id uuid; license_rev uuid; backup_license uuid; backup_revision uuid; foreign_license uuid; foreign_rev uuid;
  direct uuid; report uuid; actor uuid; work uuid; proposal uuid; result uuid; attempted date;
  versions uuid[]; log jsonb; before_plane jsonb; original jsonb; fresh jsonb;
  mark jsonb:='[{"x":1,"y":1,"start":true},{"x":32,"y":50},{"x":74,"y":72}]';
  files jsonb:='[{"name":"qa.pdf","mime":"application/pdf","data":"JVBERi0xLjQ="}]';
  policy jsonb:='[{"type":"A&P","operation":"corrective"},{"type":"A&P","operation":"watch"}]';
begin
  insert into public.accounts(id,account_name) values(tenant,'Release tests'),(other,'Other');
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
    values(plane,'QA-REL','AT45',owner,tenant,admin,'LB',3000,'qa@example.invalid','TEST',true,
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
  direct:=public.report_maintenance(plane,gen_random_uuid(),today-6,'KOPF','Corrective work');
  report:=public.report_maintenance(plane,gen_random_uuid(),today-2,'KOPF','Needs inspector');
  select to_jsonb(a) into before_plane from public.aircraft a where id=plane;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  if to_regclass('auth.local_migrations') is null then
    if exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname in ('public','private') and p.proname in ('maintenance_release_options','sign_maintenance_release')
        and (has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('anon',p.oid,'execute')))
      then raise exception 'Hosted release permissions'; end if;
    return;
  end if;
  insert into private.maintenance_release_authority values(tech,plane);
  fresh:=jsonb_set(mark,'{1,x}','59');
  set local role authenticated;
  if public.maintenance_release_options(direct) is not null then raise exception 'Open release'; end if;
  versions:=array[(public.maintenance_signoff_options(direct)#>>'{versions,0}')::uuid];
  work:=public.sign_maintenance_action(direct,versions,'corrective',today-2,'Checked',license_id,license_rev,true,mark,'[]');
  versions:=array_append(versions,work);
  log:=public.maintenance_release_options(direct);
  if log->>'work' is distinct from work::text or log->'versions' is distinct from to_jsonb(versions)
    or public.maintenance_logbooks(plane) @> '[{"released":true}]' then raise exception 'Incorrect closure %',log; end if;
  foreach actor in array array[admin,pilot,chief,backup,outsider] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.maintenance_release_options(direct) is not null or public.maintenance_logbooks(plane) @> '[{"releaseAuthorized":true}]'
      then raise exception 'Unauthorized options'; end if;
    begin
      perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,backup_license,backup_revision,fresh);
      raise exception 'Unauthorized release';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  foreach attempted in array array[today-3,today+1] loop
    begin
      perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',attempted,license_id,license_rev,fresh);
      raise exception 'Invalid date';
    exception when invalid_parameter_value then null; end;
  end loop;
  begin
    perform public.sign_maintenance_release(direct,versions,work,' ','KOPF',today,license_id,license_rev,fresh);
    raise exception 'Empty inspection type';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,license_id,license_rev,mark);
    raise exception 'Reused work signature';
  exception when sqlstate 'J1202' then null; end;
  begin
    perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,license_id,gen_random_uuid(),fresh);
    raise exception 'Stale license';
  exception when insufficient_privilege then null; end;
  begin
    perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,foreign_license,foreign_rev,fresh);
    raise exception 'Borrowed license';
  exception when insufficient_privilege then null; end;
  reset role;
  begin
    update private.crew_records set expires=today-1 where id=license_id;
    set local role authenticated;
    if public.maintenance_release_options(direct) is not null then raise exception 'Expired license visible'; end if;
    perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,license_id,license_rev,fresh);
    raise exception 'Expired license';
  exception when insufficient_privilege then null; end;
  begin
    delete from private.maintenance_release_authority where user_id=tech and aircraft_id=plane;
    set local role authenticated;
    perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,license_id,license_rev,fresh);
    raise exception 'Revoked release authorization';
  exception when insufficient_privilege then null; end;
  begin
    delete from private.technician_aircraft where user_id=tech and aircraft_id=plane;
    if exists(select from private.maintenance_release_authority where user_id=tech) then raise exception 'Orphaned grant'; end if;
    set local role authenticated;
    perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,license_id,license_rev,fresh);
    raise exception 'Revoked assignment';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  log:=public.maintenance_corrections(direct);
  proposal:=public.request_maintenance_correction(direct,work,(log->>'latest')::bigint,
    'Checked twice','Correct work note',jsonb_set(mark,'{1,x}','62'));
  if public.maintenance_release_options(direct) is not null then raise exception 'Pending correction'; end if;
  begin
    perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,license_id,license_rev,fresh);
    raise exception 'Pending correction bypass';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.review_maintenance_correction(direct,proposal,true,null);
  perform set_config('request.jwt.claim.sub',tech::text,true);
  begin
    perform public.sign_maintenance_release(direct,versions,work,'Visual','KOPF',today,license_id,license_rev,fresh);
    raise exception 'Stale work';
  exception when serialization_failure then null; end;
  versions[2]:=proposal;
  original:=public.maintenance_corrections(direct)#>'{actions,0}';
  result:=public.sign_maintenance_release(direct,versions,proposal,'Visual','KTEST',today,license_id,license_rev,fresh);
  log:=public.maintenance_corrections(direct);
  if not (public.maintenance_logbooks(plane) @> '[{"released":true,"status":"Closed","releaseWork":null}]')
    or public.maintenance_release_options(direct) is not null or log#>'{actions,1}' is distinct from original
    or log#>>'{actions,0,id}' is distinct from result::text
    or not (log->'actions' @> '[{"kind":"release","canRequest":false,"detail":"Visual","release":{"workVersion":2,"workDetail":"Checked twice","station":"KTEST","license":"TEST-1"}}]')
    or log::text like '%"points"%' then raise exception 'Bad release history %',log; end if;
  begin
    perform public.request_maintenance_correction(direct,result,(log->>'latest')::bigint,'Altered','Change',jsonb_set(mark,'{1,x}','71'));
    raise exception 'Release edited';
  exception when insufficient_privilege then null; end;
  begin
    perform public.sign_maintenance_release(direct,versions,proposal,'Duplicate','KOPF',today,license_id,license_rev,jsonb_set(mark,'{1,x}','73'));
    raise exception 'Duplicate release';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  if public.maintenance_corrections(direct) is not null then raise exception 'Cross-tenant history'; end if;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.save_maintenance_signoff_settings(tenant,1,jsonb_build_object('permissions',policy||
    '[{"operation":"corrective","scope":"required"},{"operation":"corrective","type":"A&P","scope":"inspector"}]'::jsonb));
  perform set_config('request.jwt.claim.sub',tech::text,true);
  versions:=array[(public.maintenance_signoff_options(report)#>>'{versions,0}')::uuid];
  work:=public.request_maintenance_inspection(report,versions,'corrective',today,'Inspect',license_id,license_rev,
    false,jsonb_set(mark,'{1,x}','75'),files,admin);
  if public.maintenance_release_options(report) is not null then raise exception 'Unapproved work'; end if;
  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform public.review_maintenance_inspection(report,work,true,null,foreign_license,foreign_rev,mark,0);
  if public.maintenance_release_options(report) is not null then raise exception 'Inspector implied authority'; end if;
  perform set_config('request.jwt.claim.sub',tech::text,true);
  if public.maintenance_release_options(report)->>'work' is distinct from work::text
    or public.maintenance_logbooks(plane) @> jsonb_build_array(jsonb_build_object('id',report,'released',true))
    then raise exception 'Unexpected release after inspection'; end if;
  reset role;
  if before_plane is distinct from (select to_jsonb(a) from public.aircraft a where id=plane)
    or (select count(*) from private.maintenance_actions where entry_id in (report,direct) and kind='release')<>1
    then raise exception 'Aircraft changed or wrong release count'; end if;
end;
$$;
rollback;
