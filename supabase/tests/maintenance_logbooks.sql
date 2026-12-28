-- JET-12. Test the authenticated boundary first, then the private evidence constraints.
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
  member_revision uuid;
  book uuid;
  action bigint;
  proposal uuid;
  evidence jsonb;
  rows jsonb;
  attempt uuid;
  actor uuid;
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
  select revision into member_revision from public.users where id=crew;
  set local role anon;
  begin
    perform public.maintenance_logbooks();
    raise exception 'Anonymous list';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform from private.maintenance_versions;
    raise exception 'Direct history access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.technician_assignments(crew,member_revision,array[foreign_plane]);
    raise exception 'Cross-tenant technician assignment';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.technician_assignments(crew,member_revision,array[first_plane,first_plane]);
    raise exception 'Duplicate assignment';
  exception when invalid_parameter_value then null; end;
  rows:=public.technician_assignments(crew,member_revision,array[second_plane]);
  if rows->'aircraft'<>to_jsonb(array[second_plane]) then raise exception 'Wrong technician fleet'; end if;
  begin
    perform public.technician_assignments(crew,member_revision,array[]::uuid[]);
    raise exception 'Stale assignment';
  exception when serialization_failure then null; end;
  member_revision:=(rows->>'revision')::uuid;
  begin
    perform public.report_maintenance(first_plane,token,day0+1,'KOPF','Test');
    raise exception 'Future date';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.report_maintenance(first_plane,token,day0,'KOPF','Test',null,'20');
    raise exception 'Section without chapter';
  exception when invalid_parameter_value then null; end;
  perform public.report_maintenance(first_plane,token,day0,'KOPF','Test');
  perform set_config('request.jwt.claim.sub',crew::text,true);
  book:=public.report_maintenance(second_plane,token,day0,'KOPF','Light','33','20');
  if book is distinct from public.report_maintenance(second_plane,token,day0,'KOPF','Light','33','20')
    then raise exception 'Retry issued another folio'; end if;
  begin
    perform public.report_maintenance(second_plane,token,day0,'KOPF','Changed');
    raise exception 'Conflicting replay';
  exception when invalid_parameter_value then null; end;
  rows:=public.maintenance_logbooks();
  if jsonb_array_length(rows)<>2 or not (public.maintenance_logbooks(first_plane)->0
       @> '{"pilot":true,"technician":false,"manager":false}')
    or not (public.maintenance_logbooks(second_plane)->0
       @> '{"pilot":false,"technician":true,"status":"Open","folio":"MNT-00081","snapshot":{"fuel":3000}}')
    then raise exception 'Mixed role scope %',rows; end if;
  begin
    perform public.technician_assignments(crew,member_revision,array[first_plane]);
    raise exception 'Self-assigned technician';
  exception when insufficient_privilege then null; end;
  foreach actor in array array[proprietor,outsider] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.maintenance_logbooks()<>'[]' then raise exception 'Foreign read'; end if;
    begin
      perform public.report_maintenance(second_plane,token,day0,'KOPF','Test');
      raise exception 'Foreign write';
    exception when insufficient_privilege then null; end;
  end loop;
  reset role;
  perform set_config('request.jwt.claim.sub',crew::text,true);
  if not exists (select from public.aircraft where id=second_plane and maintenance_logbook_starting_number=82
    and aircraft_logbook_starting_number=43 and fuel_on_board=3000 and airframe_landings=72
    and airframe_total_seconds=362820 and next_maintenance_date=day0+30)
    then raise exception 'Unexpected posting'; end if;
  update public.aircraft set fuel_on_board=1800 where id=second_plane;
  rows:=public.maintenance_logbooks(second_plane)->0;
  if rows#>>'{snapshot,fuel}'<>'3000.00' or jsonb_array_length(rows#>'{snapshot,engines}')<>2
    then raise exception 'Snapshot changed %',rows; end if;

  -- Internal fixtures exercise the model without exposing a signing API.
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(book,'watch',crew,'Test','technician') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision)
    values(book,action,1,'Watch',crew,'original');
  if not (public.maintenance_logbooks(second_plane)->0 @> '{"status":"Open","mwi":true}')
    then raise exception 'Watch did not persist'; end if;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(book,'corrective',crew,'Test','technician') returning id into action;
  evidence:=jsonb_build_object('signer',crew,'license','TEST-ONLY','signed_at',now(),
    'points','[{"x":0,"y":0},{"x":1,"y":2}]'::jsonb);
  begin
    perform set_config('request.jwt.claim.sub',manager::text,true);
    insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
      values(book,'corrective',manager,'Manager','technician') returning id into action;
    insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature)
      values(book,action,1,'Invalid',manager,'original',evidence||jsonb_build_object('signer',manager));
    raise exception 'Manager signed as an unassigned technician';
  exception when insufficient_privilege then null; end;
  select id into strict action from private.maintenance_actions where entry_id=book and kind='corrective';
  begin
    insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature)
      values(book,action,1,'Invalid',crew,'original',evidence||'{"points":[]}');
    raise exception 'Empty signature';
  exception when check_violation then null; end;
  begin
    insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature,fields)
      values(book,action,1,'Invalid',crew,'original',evidence,'{"inspector_required":true}');
    raise exception 'Missing second signer';
  exception when check_violation then null; end;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature)
    values(book,action,1,'Resolved',crew,'original',evidence);
  if not (public.maintenance_logbooks(second_plane)->0 @> '{"status":"Closed","mwi":false,"canEdit":false}')
    then raise exception 'Unresolved watch'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature,reason)
      values(book,action,2,'Invalid',manager,'pending',evidence,'Copied');
    raise exception 'Reused signature';
  exception when check_violation then null; end;
  evidence:=jsonb_set(evidence,'{points,1,x}','5');
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature,reason)
    values(book,action,2,'Corrected',manager,'pending',evidence,'Clarify') returning id into proposal;
  if (select detail from private.maintenance_current where action_id=action)<>'Resolved'
    then raise exception 'Proposal already effective'; end if;
  begin
    update private.maintenance_versions set decision='approved' where id=proposal;
    raise exception 'Self approval';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',reviewer::text,true);
  begin
    update private.maintenance_versions set decision='approved',detail='Substituted' where id=proposal;
    raise exception 'Modified pending content';
  exception when insufficient_privilege then null; end;
  update private.maintenance_versions set decision='approved' where id=proposal;
  if not exists (select from private.maintenance_current where action_id=action and version=2 and detail='Corrected')
    then raise exception 'Independent approval'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  evidence:=jsonb_set(evidence,'{points,1,x}','9');
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature,reason)
    values(book,action,3,'Proposed',manager,'pending',evidence,'Review') returning id into proposal;
  begin
    insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature,reason)
      values(book,action,3,'Duplicate',manager,'pending',jsonb_set(evidence,'{points,1,x}','8'),'Duplicate');
    raise exception 'Multiple pending proposals';
  exception when unique_violation then null; end;
  perform set_config('request.jwt.claim.sub',reviewer::text,true);
  begin
    update private.maintenance_versions set decision='rejected' where id=proposal;
    raise exception 'Missing rejection reason';
  exception when check_violation then null; end;
  update private.maintenance_versions set decision='rejected',rejection='Invalid correction' where id=proposal;
  if (select version from private.maintenance_current where action_id=action)<>2
    then raise exception 'Rejection changed the effective action'; end if;
  begin
    delete from private.maintenance_entries where id=book;
    raise exception 'History deleted';
  exception when insufficient_privilege then null; end;
  perform public.technician_assignments(crew,member_revision,array[]::uuid[]);
  perform set_config('request.jwt.claim.sub',crew::text,true);
  if public.maintenance_logbooks(second_plane)<>'[]' or jsonb_array_length(public.maintenance_logbooks())<>1
    then raise exception 'Revocation broke isolation'; end if;
  begin
    attempt:=public.report_maintenance(second_plane,token,day0,'KOPF','Light','33','20');
    raise exception 'Revoked operator got %',attempt;
  exception when insufficient_privilege then null; end;

  -- The DMI due date is supplied by the fixture. Operational deadlines are not inferred.
  select id into strict book from private.maintenance_entries where aircraft_id=first_plane;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(book,'defer',crew,'Test','pilot') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,category,due_date)
    values(book,action,1,'Test deferral',crew,'original','B',day0+3);
  rows:=public.maintenance_logbooks(first_plane)->0;
  if not (rows @> '{"status":"Closed","dmi":true,"canEdit":false}') or (rows->>'due')::date is distinct from day0+3
    then raise exception 'Lost outstanding deferral'; end if;
  delete from public.user_roles where user_id=crew and role_code='pilot';
  if public.maintenance_logbooks()<>'[]' then raise exception 'No assignment should yield no entries'; end if;
end;
$$;
rollback;
