-- Synthetic identities only. The entire fixture and all changes roll back.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  own uuid := gen_random_uuid();
  neighbor uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  other_manager uuid := gen_random_uuid();
  reader uuid := gen_random_uuid();
  blocked uuid := gen_random_uuid();
  pilot uuid := gen_random_uuid();
  tech uuid := gen_random_uuid();
  jet uuid := gen_random_uuid();
  privileged uuid := gen_random_uuid();
  doc uuid;
  temporary_id uuid;
  sample jsonb;
  rev uuid;
  fid uuid;
  workspace jsonb;
  payload jsonb := '{"kind":"license","issued":"2026-12-01","expires":"2027-01-01",
    "details":{"licenseType":"ATP","number":"TEST-18","authority":"Test"}}';
  files jsonb := '[{"name":"crew.pdf","mime":"application/pdf","data":"JVBERi0xLjQ="}]';
begin
  insert into public.accounts(id,account_name) values(tenant,'A'),(other,'B');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(own,tenant,'Owner A'),(neighbor,tenant,'Owner B');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[jet,manager,other_manager,reader,blocked,pilot,tech,privileged]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values
    (jet,'jetorg',null,null),(manager,'account',tenant,null),(other_manager,'account',other,null),
    (reader,'aircraft_owner',tenant,own),(blocked,'account',tenant,null),
    (pilot,'aircraft_owner',tenant,own),(tech,'aircraft_owner',tenant,neighbor),(privileged,'account',tenant,null);
  insert into public.user_roles(user_id,role_code) values(jet,'superadmin'),(manager,'admin'),(other_manager,'admin'),
    (reader,'financial'),(blocked,'dispatcher'),(blocked,'admin'),(pilot,'pilot'),(tech,'technician'),(privileged,'superadmin'),
    (privileged,'flight_attendant'),(privileged,'technician');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  workspace := public.crew_workspace(privileged,true);
  if workspace#>'{members,0,kinds}' is distinct from '["license","passport","training"]'::jsonb
    or workspace#>>'{members,0,canManage}' is distinct from 'false'
    then raise exception 'Incorrect combined role permissions'; end if;
  begin perform public.write_crew_record(privileged,null,null,payload,'[]','{}',false);
    raise exception 'Admin modified a superadmin'; exception when insufficient_privilege then null; end;
  for sample in select value from jsonb_array_elements('[
    {"kind":"passport","details":{"number":"TEST","birth":"1990-01-01","nationality":"Example"}},
    {"kind":"medical","details":{"medicalClass":"2nd","authority":"Test"}},
    {"kind":"training","details":{"title":"Recurrent","company":"Example","aircraft":"C172","grounding":"No"}}
  ]'::jsonb) loop
    sample := payload || sample;
    temporary_id := public.write_crew_record(pilot,null,null,sample,'[]','{}',false);
    workspace := public.crew_workspace(pilot);
    if workspace#>'{records,0,details}' is distinct from sample->'details' then raise exception 'Field mismatch'; end if;
    rev := (workspace#>>'{records,0,revision}')::uuid;
    perform public.write_crew_record(pilot,temporary_id,rev,sample||'{"expires":"2027-02-01"}','[]','{}',false);
    workspace := public.crew_workspace(pilot);
    if workspace#>>'{records,0,expires}' is distinct from '2027-02-01' then raise exception 'Edit failed'; end if;
    rev := (workspace#>>'{records,0,revision}')::uuid;
    perform public.write_crew_record(pilot,temporary_id,rev,null,'[]','{}',true);
  end loop;
  doc := public.write_crew_record(pilot,null,null,payload,files,'{}',false);
  workspace := public.crew_workspace(pilot);
  rev := (workspace#>>'{records,0,revision}')::uuid;
  fid := (workspace#>>'{records,0,files,0,id}')::uuid;
  if fid is null or workspace#>>'{records,0,notice}' is distinct from '2026-12-02'
    or jsonb_array_length(workspace#>'{members,0,kinds}') <> 4 then raise exception 'Invalid document'; end if;
  begin perform public.write_crew_record(tech,null,null,
    '{"kind":"medical","issued":"2026-01-01","expires":"2027-01-01","details":{"medicalClass":"1st","authority":"Test"}}','[]','{}',false);
    raise exception 'Role capability ignored'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',reader::text,true);
  if jsonb_array_length(public.crew_workspace()->'members')<>1 or public.crew_file(fid)->>'data' is distinct from 'JVBERi0xLjQ='
    then raise exception 'Owner scope or file mismatch'; end if;
  begin perform public.write_crew_record(pilot,null,null,payload,'[]','{}',false);
    raise exception 'Read-only creation'; exception when insufficient_privilege then null; end;
  begin perform public.write_crew_record(pilot,doc,rev,payload,'[]','{}',false);
    raise exception 'Read-only edit'; exception when insufficient_privilege then null; end;
  begin perform public.write_crew_record(pilot,doc,rev,payload,'[]','{}',true);
    raise exception 'Read-only deletion'; exception when insufficient_privilege then null; end;
  begin perform public.crew_workspace(tech); raise exception 'Neighbor read'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',other_manager::text,true);
  if public.crew_file(fid) is not null then raise exception 'Cross-account download'; end if;
  begin perform public.write_crew_record(pilot,doc,rev,payload,'[]','{}',false);
    raise exception 'Cross-account edit'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',blocked::text,true);
  begin perform public.crew_workspace(); raise exception 'Dispatcher read'; exception when insufficient_privilege then null; end;
  if public.crew_file(fid) is not null then raise exception 'Dispatcher download'; end if;
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  if public.crew_file(fid) is not null then raise exception 'Pilot used direct URL'; end if;
  perform set_config('request.jwt.claim.sub',jet::text,true);
  begin perform public.write_crew_record(pilot,doc,rev,payload,
    '[{"name":"bad.pdf","mime":"application/pdf","data":"YWJj"}]',array[fid],false);
    raise exception 'Spoofed type'; exception when check_violation then null; end;
  if public.crew_file(fid) is null then raise exception 'Partial change on failure'; end if;
  perform public.write_crew_record(pilot,doc,rev,payload||'{"expires":null}','[]',array[fid],false);
  if public.crew_file(fid) is not null then raise exception 'Removed attachment still available'; end if;
  begin perform public.write_crew_record(pilot,doc,rev,payload,'[]','{}',true);
    raise exception 'Stale deletion'; exception when serialization_failure then null; end;
  rev := (public.crew_workspace(pilot)#>>'{records,0,revision}')::uuid;
  perform public.write_crew_record(pilot,doc,rev,null,'[]','{}',true);
  if jsonb_array_length(public.crew_workspace(pilot)->'records')<>0 then raise exception 'Deletion failed'; end if;
end;
$$;
rollback;
