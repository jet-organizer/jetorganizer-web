-- JET-12. Exercise the invitation trigger, edit transaction and directory as API roles.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  other_owner uuid := gen_random_uuid();
  actor uuid;
  manager uuid := gen_random_uuid();
  reader uuid := gen_random_uuid();
  jet uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  flight uuid := gen_random_uuid();
  maintenance uuid := gen_random_uuid();
  foreign_plane uuid := gen_random_uuid();
  address text := member||'@example.invalid';
  ticket uuid;
  rev uuid;
  bad jsonb;
  profile jsonb;
  d jsonb := jsonb_build_object('first','QA','last','Technician','phone','+12025550147',
    'type','account','account',tenant,'status','active','codes',array['technician','pilot'],
    'ratings',array['AT45'],'aircraft',array[flight],'technicianAircraft',array[maintenance]);
begin
  insert into public.accounts(id,account_name) values(tenant,'Account QA'),(other,'Other QA');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'QA'),(other_owner,other,'Outside');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[manager,reader,jet]) id;
  insert into public.users(id,user_type,account_id) values
    (manager,'account',tenant),(reader,'account',tenant),(jet,'jetorg',null);
  insert into public.user_roles(user_id,role_code) values(manager,'admin'),(reader,'financial'),(jet,'superadmin');
  insert into public.aircraft(id,aircraft_type,registration,aircraft_owner_id,account_id,created_by,
    fuel_unit,maintenance_email,maintenance_contract,uses_aircraft_logbook)
    values(flight,'AT45','QA12P',owner,tenant,manager,'LB','qa@example.invalid','QA',false),
          (maintenance,'A320','QA12T',owner,tenant,manager,'LB','qa@example.invalid','QA',false),
          (foreign_plane,'A320','QA12X',other_owner,other,manager,'LB','qa@example.invalid','QA',false);
  set local role service_role;
  foreach bad in array array[jsonb_build_array(foreign_plane),jsonb_build_array(flight,flight),
      '["bad"]'::jsonb,'[null]'::jsonb,'null'::jsonb] loop
    begin
      perform public.prepare_directory_invite(manager,address,jsonb_set(d,'{technicianAircraft}',bad));
      raise exception 'Invalid technical assignment accepted';
    exception when sqlstate 'J1802' then null; end;
  end loop;
  begin
    perform public.prepare_directory_invite(jet,address,d);
    raise exception 'JetOrg assigned technical access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.prepare_directory_invite(manager,address,d||jsonb_build_object('type','aircraft_owner','owner',owner));
    raise exception 'Owner assigned technical access';
  exception when insufficient_privilege then null; end;
  ticket := public.prepare_directory_invite(manager,address,d);
  reset role;
  insert into auth.users(id,email,raw_user_meta_data) values(member,address,jsonb_build_object('jet_invite',ticket));
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  select r into strict profile from jsonb_array_elements(public.user_directory()->'rows') r where r->>'id'=member::text;
  if profile->'technicianAircraft' is distinct from d->'technicianAircraft' or profile->'aircraft' is distinct from d->'aircraft'
    or jsonb_array_length(public.user_directory()->'aircraft')<>2 then raise exception 'Incorrect directory'; end if;
  rev := (profile->>'revision')::uuid;
  foreach actor in array array[reader,jet] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if exists(select from jsonb_array_elements(public.user_directory()->'rows') r where r->'technicianAircraft'<>'[]')
      then raise exception 'Assignment leaked'; end if;
    begin
      perform public.change_directory_user(member,rev,d,false);
      raise exception 'Unauthorized edit';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.change_directory_user(member,rev,d||jsonb_build_object('first','Bad','aircraft','[]'::jsonb,
      'account',other,'technicianAircraft',array[foreign_plane]),false);
    raise exception 'Cross-account edit';
  exception when sqlstate 'J1802' then null; end;
  if not exists(select from jsonb_array_elements(public.user_directory()->'rows') r where r=profile)
    then raise exception 'Partial write'; end if;
  perform public.change_directory_user(member,rev,d-'technicianAircraft',false);
  if public.technician_assignments(member)->'aircraft' is distinct from d->'technicianAircraft'
    then raise exception 'Omission revoked access'; end if;
  begin
    perform public.change_directory_user(member,rev,d,false);
    raise exception 'Stale edit';
  exception when serialization_failure then null; end;
  rev := (public.technician_assignments(member)->>'revision')::uuid;
  perform public.change_directory_user(member,rev,d||'{"technicianAircraft":[]}',false);
  if public.technician_assignments(member)->'aircraft'<>'[]' then raise exception 'Clear failed'; end if;
  rev := (public.technician_assignments(member)->>'revision')::uuid;
  perform public.change_directory_user(member,rev,d,false);
  rev := (public.technician_assignments(member)->>'revision')::uuid;
  perform public.change_directory_user(member,rev,(d-'technicianAircraft')||'{"codes":["pilot"]}',false);
  reset role;
  if exists(select from private.technician_aircraft where user_id=member)
    or not exists(select from private.pilot_aircraft where user_id=member and aircraft_id=flight)
    then raise exception 'Role removal changed the wrong fleet'; end if;
end;
$$;
rollback;
