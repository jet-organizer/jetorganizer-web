-- JET-12. Exercise Edit entry through the same authenticated RPCs as the Web app.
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
  report uuid;
  revision uuid;
  previous uuid;
  first_file uuid;
  another uuid;
  actor uuid;
  before_edit jsonb;
  history jsonb;
  summary jsonb;
  files jsonb;
  full_upload jsonb;
  watch bigint;
  proposal uuid;
  signed jsonb;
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
  update public.users set full_name='Original Pilot' where id=crew;
  update public.users set full_name='QA Supervisor' where id=manager;
  files:=jsonb_build_array(
    jsonb_build_object('name','first.pdf','mime','application/pdf','data',encode(convert_to('%PDF-1.4 abc','utf8'),'base64')),
    jsonb_build_object('name','kept.jpg','mime','image/jpeg','data',encode(decode('ffd8ff00','hex'),'base64')));
  set local role anon;
  begin
    perform public.maintenance_report_history(token);
    raise exception 'Anonymous history';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',crew::text,true);
  report:=(public.submit_maintenance_report(first_plane,token,day0,'KMIA','Original','33','101',files)->>'id')::uuid;
  before_edit:=public.maintenance_logbooks(first_plane)->0;
  revision:=(before_edit->>'revision')::uuid;
  first_file:=(before_edit#>>'{attachments,0,id}')::uuid;
  if not (before_edit @> '{"canEdit":true,"version":1}') then raise exception 'Reporter blocked'; end if;
  begin
    perform public.edit_maintenance_report(report,revision,'KMIA','Original','33','101','No change','{}','[]');
    raise exception 'No-op revision';
  exception when sqlstate 'J1201' then null; end;
  begin
    perform public.edit_maintenance_report(report,revision,'KFLL','Changed','33','101',E' \t ','{}','[]');
    raise exception 'Missing reason';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.edit_maintenance_report(report,revision,'KFLL','Changed','33','10','Bad ATA','{}','[]');
    raise exception 'Invalid ATA pair';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.edit_maintenance_report(report,revision,'KFLL','Changed','33','101','Fake ID',array[token],'[]');
    raise exception 'Foreign file removed';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.edit_maintenance_report(report,revision,'KFLL','Changed','33','101','Bad bytes',array[first_file],
      jsonb_set(files,'{0,data}','"ZmFrZQ=="'));
    raise exception 'Invalid attachment';
  exception when check_violation then null; end;
  select jsonb_agg(jsonb_build_object('name',i||'.jpg','mime','image/jpeg','data',
    replace(encode(decode('ffd8ff'||repeat('00',153597),'hex'),'base64'),E'\n','')))
    into full_upload from generate_series(1,6) i;
  begin
    perform public.edit_maintenance_report(report,revision,'KMIA','Original','33','101','Too large','{}',full_upload);
    raise exception 'Retained evidence excluded from size limit';
  exception when check_violation then null; end;
  if public.maintenance_logbooks(first_plane)->0 is distinct from before_edit then raise exception 'Partial save'; end if;
  perform public.edit_maintenance_report(report,revision,'KFLL','Corrected','72-R','10-2','Correct station and ATA',
    array[first_file],jsonb_build_array(jsonb_set(files->0,'{name}','"new.pdf"')));
  summary:=public.maintenance_logbooks(first_plane)->0;
  if not (summary @> '{"station":"KFLL","detail":"Corrected","version":2,"status":"Open","ata":{"chapterId":"72-R","sectionId":"10-2"}}')
    or summary->'snapshot' is distinct from before_edit->'snapshot' or summary->'folio'<>before_edit->'folio'
    or summary->'reporter'<>before_edit->'reporter' or summary->'date'<>before_edit->'date'
    or jsonb_array_length(summary->'attachments')<>2
    or summary#>>'{attachments,0,id}'<>before_edit#>>'{attachments,1,id}'
    or summary#>>'{attachments,1,name}'<>'new.pdf'
    then raise exception 'Wrong revision %',summary; end if;
  begin
    perform public.edit_maintenance_report(report,revision,'KMIA','Stale',null,null,'Outdated','{}','[]');
    raise exception 'Stale revision accepted';
  exception when serialization_failure then null; end;
  revision:=(summary->>'revision')::uuid;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.edit_maintenance_report(report,revision,'KFLL','Supervisor edit',null,null,'Verify aircraft log','{}','[]');
  summary:=public.maintenance_logbooks(first_plane)->0;
  revision:=(summary->>'revision')::uuid;
  history:=public.maintenance_report_history(report);
  if jsonb_array_length(history)<>3 or not (history->0 @> '{"version":3,"editor":"QA Supervisor","reason":"Verify aircraft log","ata":{}}')
    or not (history->1 @> '{"version":2,"editor":"Original Pilot","station":"KFLL","detail":"Corrected"}')
    or not (history->2 @> '{"version":1,"editor":"Original Pilot","station":"KMIA","detail":"Original"}')
    or history#>'{1,attachments}' is distinct from history#>'{0,attachments}'
    or history#>'{2,attachments}' is distinct from before_edit->'attachments'
    or public.maintenance_attachment(first_file) is distinct from files->0
    then raise exception 'Incomplete history %',history; end if;
  another:=public.report_maintenance(first_plane,gen_random_uuid(),day0,'KMIA','Supervisor only');
  perform set_config('request.jwt.claim.sub',crew::text,true);
  select (v->>'revision')::uuid into previous from jsonb_array_elements(public.maintenance_logbooks(first_plane)) v
    where v->>'id'=another::text and v->>'canEdit'='false';
  if previous is null then raise exception 'Assigned non-author offered edit'; end if;
  begin
    perform public.edit_maintenance_report(another,previous,'KAUS','Forbidden',null,null,'Other author','{}','[]');
    raise exception 'Assigned non-author edited';
  exception when insufficient_privilege then null; end;
  another:=public.report_maintenance(second_plane,token,day0,'KOPF','Technical');
  previous:=(public.maintenance_logbooks(second_plane)#>>'{0,revision}')::uuid;
  perform public.edit_maintenance_report(another,previous,'KOPF','Technical update',null,null,'Own technician report','{}','[]');

  reset role;
  if not exists(select from public.aircraft where id=first_plane and maintenance_logbook_starting_number=83
    and aircraft_logbook_starting_number=43 and fuel_on_board=3000 and airframe_landings=72
    and next_maintenance_date is null) then raise exception 'Counter or scheduled work changed'; end if;
  delete from private.pilot_type_ratings where user_id=crew;
  set local role authenticated;
  foreach actor in array array[proprietor,outsider,crew] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.maintenance_report_history(report)<>'[]' or public.maintenance_attachment(first_file) is not null
      then raise exception 'History leaked'; end if;
    begin
      perform public.edit_maintenance_report(report,revision,'KOPF','Denied',null,null,'Forbidden','{}','[]');
      raise exception 'Unauthorized write';
    exception when insufficient_privilege then null; end;
  end loop;
  reset role;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,reason)
    select report,action_id,4,'Proposed',manager,'pending','Review' from private.maintenance_current
    where entry_id=report and kind='report' returning id into proposal;
  begin
    perform public.edit_maintenance_report(report,revision,'KOPF','Denied',null,null,'Pending','{}','[]');
    raise exception 'Pending review bypassed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',reviewer::text,true);
  update private.maintenance_versions set decision='rejected',rejection='Not needed' where id=proposal;
  if public.maintenance_report_history(report) is distinct from history then raise exception 'Rejected proposal published'; end if;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'void',reviewer,'Supervisor','manager') returning id into watch;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision)
    values(report,watch,1,'Void QA fixture',reviewer,'original');
  if not (public.maintenance_logbooks(first_plane) @> jsonb_build_array(
    jsonb_build_object('id',report,'status','Voided','canEdit',false))) then raise exception 'Void editable'; end if;
  begin
    perform public.edit_maintenance_report(report,revision,'KOPF','Denied',null,null,'Voided','{}','[]');
    raise exception 'Manager changed void';
  exception when insufficient_privilege then null; end;

  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(another,'watch',crew,'Technician','technician') returning id into watch;
  perform set_config('request.jwt.claim.sub',crew::text,true);
  signed:=jsonb_build_object('signer',crew,'license','TEST-ONLY','signed_at',now(),
    'points','[{"x":0,"y":0},{"x":2,"y":3}]'::jsonb);
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature)
    values(another,watch,1,'Watch',crew,'original',signed);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',reviewer::text,true);
  summary:=public.maintenance_logbooks(second_plane)->0;
  if not (summary @> '{"canEdit":false,"status":"Open","mwi":true}') then raise exception 'Signed watch editable'; end if;
  begin
    perform public.edit_maintenance_report(another,(summary->>'revision')::uuid,'KMIA','After signature',null,null,'Signed','{}','[]');
    raise exception 'Manager changed signed watch';
  exception when insufficient_privilege then null; end;
end;
$$;
rollback;
