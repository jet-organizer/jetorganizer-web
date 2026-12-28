-- JET-12. Exercise Add new entry through the same authenticated RPCs as the Web app.
begin;
do $$
declare
  tenant uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  owner uuid:=gen_random_uuid();
  outsider_owner uuid:=gen_random_uuid();
  manager uuid:=gen_random_uuid();
  reviewer uuid:=gen_random_uuid();
  crew uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid();
  proprietor uuid:=gen_random_uuid();
  first_plane uuid:=gen_random_uuid();
  second_plane uuid:=gen_random_uuid();
  foreign_plane uuid:=gen_random_uuid();
  token uuid:=gen_random_uuid();
  day0 date:=(now() at time zone 'UTC')::date;
  options jsonb;
  files jsonb;
  result jsonb;
  summary jsonb;
  evidence uuid;
  actor uuid;
  invalid jsonb;
begin
  insert into public.accounts(id,account_name) values(tenant,'Maintenance QA'),(other,'Other');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name)
    values(owner,tenant,'Owner'),(outsider_owner,other,'Other owner');
  insert into auth.users(id,email_confirmed_at)
    select id,now() from unnest(array[manager,reviewer,crew,outsider,proprietor]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values
    (manager,'account',tenant,null),(reviewer,'account',tenant,null),(crew,'account',tenant,null),
    (outsider,'account',other,null),(proprietor,'aircraft_owner',tenant,owner);
  insert into public.user_roles(user_id,role_code) values(manager,'admin'),(reviewer,'superadmin'),
    (crew,'pilot'),(crew,'technician'),(outsider,'superadmin'),(proprietor,'superadmin');
  insert into public.aircraft(id,registration,aircraft_type,aircraft_owner_id,account_id,created_by,
    fuel_unit,fuel_on_board,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,
    maintenance_logbook_starting_number,airframe_total_seconds,airframe_landings,next_maintenance_date)
    select id,reg,'AT45',oid,aid,manager,'LB',3000,'qa@example.invalid','TEST',true,
      'FLT',43,'MNT',81,362820,72,day0+30
    from (values(first_plane,'QA12A',owner,tenant),(second_plane,'QA12B',owner,tenant),
      (foreign_plane,'QA12C',outsider_owner,other)) p(id,reg,oid,aid);
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(crew,'AT45');
  insert into private.pilot_aircraft(user_id,aircraft_id) values(crew,first_plane);
  update public.aircraft set next_maintenance_date=null where id=first_plane;
  insert into private.technician_aircraft(user_id,aircraft_id) values(crew,second_plane);
  set local role anon;
  begin
    perform public.maintenance_report_options();
    raise exception 'Anonymous form access';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',crew::text,true);
  options:=public.maintenance_report_options();
  if options is null or jsonb_array_length(options->'fleet')<>2
    or jsonb_array_length(options->'chapters')<>85
    or (select sum(jsonb_array_length(c->'sections')) from jsonb_array_elements(options->'chapters') c)<>410
    or not (options->'chapters' @> '[{"id":"72-R","code":"72"},{"id":"72-T","code":"72"},{"id":"300","sections":[]}]')
    then raise exception 'Unexpected form scope or catalog'; end if;
  begin
    perform from private.ata_chapters;
    raise exception 'Direct catalog access';
  exception when insufficient_privilege then null; end;
  foreach invalid in array array['["33","10"]'::jsonb,'["72","10"]','["999",null]','[null,"101"]'] loop
    begin
      perform public.submit_maintenance_report(first_plane,token,day0,'KOPF','QA',invalid->>0,invalid->>1,'[]');
      raise exception 'Unrecognized ATA pair %',invalid;
    exception when invalid_parameter_value then null; end;
  end loop;

  files:=jsonb_build_array(
    jsonb_build_object('name','a.pdf','mime','application/pdf','data',encode(convert_to('%PDF-1.4 test','utf8'),'base64')),
    jsonb_build_object('name','b.png','mime','image/png','data',encode(decode('89504e470d0a1a0a00','hex'),'base64')),
    jsonb_build_object('name','c.jpg','mime','image/jpeg','data',encode(decode('ffd8ff00','hex'),'base64')));
  foreach invalid in array array[
    jsonb_set(files,'{1,data}','"iVBORwAAAAA="'),
    jsonb_set(files,'{2,name}','"../invalid.jpg"'),
    jsonb_set(files,'{0,data}',to_jsonb(repeat('A',204804))),
    (select jsonb_agg(jsonb_set(files->0,'{data}',to_jsonb('JVBERi0x'||repeat('A',204792)))) from generate_series(1,7))
  ] loop
    begin
      perform public.submit_maintenance_report(first_plane,token,day0,'KOPF','QA','33','101',invalid);
      raise exception 'Invalid upload accepted';
    exception when check_violation or invalid_parameter_value then null; end;
  end loop;
  if public.maintenance_logbooks()<>'[]' then raise exception 'Partial submission'; end if;
  result:=public.submit_maintenance_report(first_plane,token,day0,'KOPF','QA','33','101',files);
  if result->>'folio' is distinct from 'MNT-00081' or
    result is distinct from public.submit_maintenance_report(first_plane,token,day0,'KOPF','QA','33','101',files)
    then raise exception 'Retry or failed submission changed numbering'; end if;
  begin
    perform public.submit_maintenance_report(first_plane,token,day0,'KOPF','QA','33','101',
      jsonb_set(files,'{2,data}','"/9j/AQ=="'));
    raise exception 'Conflicting file on retry';
  exception when invalid_parameter_value then null; end;
  summary:=public.maintenance_logbooks(first_plane)->0;
  if summary is null or not (summary @> '{"status":"Open","ata":{"chapter":"33","chapterName":"Lights","section":"101"}}')
    or jsonb_array_length(summary->'attachments')<>3 or summary#>'{attachments,0}' ? 'data'
    or summary->'snapshot' is distinct from options#>'{fleet,0,readings}'
    then raise exception 'Wrong report projection %',summary; end if;
  evidence:=(summary#>>'{attachments,0,id}')::uuid;
  if public.maintenance_attachment(evidence) is distinct from files->0
    then raise exception 'File mismatch'; end if;

  perform public.submit_maintenance_report(second_plane,gen_random_uuid(),day0,'KOPF','Engine','72-R','10-2','[]');
  perform public.submit_maintenance_report(second_plane,gen_random_uuid(),day0,'KOPF','Engine','72-T','10-1','[]');
  if not (public.maintenance_logbooks(second_plane) @>
    '[{"ata":{"chapterId":"72-R","sectionName":"Front Section"}},{"ata":{"chapterId":"72-T","sectionId":"10-1"}}]')
    then raise exception 'Ambiguous chapter or section'; end if;
  reset role;
  delete from private.pilot_type_ratings where user_id=crew;
  set local role authenticated;
  foreach actor in array array[crew,outsider,proprietor] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.maintenance_attachment(evidence) is not null
      or coalesce(public.maintenance_report_options()->'fleet','[]') @> jsonb_build_array(jsonb_build_object('id',first_plane))
      then raise exception 'Out-of-scope file or aircraft'; end if;
    begin
      perform public.submit_maintenance_report(first_plane,token,day0,'KOPF','QA','33','101',files);
      raise exception 'Unauthorized retry';
    exception when insufficient_privilege then null; end;
  end loop;
  reset role;
  delete from private.technician_aircraft where user_id=crew;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',crew::text,true);
  if public.maintenance_report_options() is not null or public.maintenance_logbooks()<>'[]'
    then raise exception 'Unassigned crew received form data'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  if public.maintenance_attachment(evidence) is distinct from files->0
    then raise exception 'Manager denied'; end if;
  reset role;
  update public.aircraft set status='inactive' where id=second_plane;
  set local role authenticated;
  if jsonb_array_length(public.maintenance_report_options()->'fleet') is distinct from 1
    then raise exception 'Inactive plane in picker'; end if;
  begin
    perform public.submit_maintenance_report(second_plane,gen_random_uuid(),day0,'KOPF','QA',null,null,'[]');
    raise exception 'Inactive plane accepted a new report';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
