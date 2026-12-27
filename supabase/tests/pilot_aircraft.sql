-- Exercise real invitation and edit permissions without sending email.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  neighbor uuid := gen_random_uuid();
  outside_owner uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  owner_admin uuid := gen_random_uuid();
  reader uuid := gen_random_uuid();
  pilot uuid := gen_random_uuid();
  first_plane uuid := gen_random_uuid();
  second_plane uuid := gen_random_uuid();
  neighbor_plane uuid := gen_random_uuid();
  foreign_plane uuid := gen_random_uuid();
  ticket uuid;
  rev uuid;
  address text := 'pilot-'||pilot||'@example.com';
  d jsonb := jsonb_build_object('first','Test','last','Pilot','phone','+12025550147',
    'codes',array['pilot','technician'],'status','active','type','aircraft_owner','account',tenant,
    'owner',owner,'ratings',array['A320','AT45'],'aircraft',array[first_plane,second_plane]);
  bad jsonb;
  directory jsonb;
begin
  insert into public.accounts(id,account_name) values(tenant,'Pilot test'),(other,'Outside');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name)
    values(owner,tenant,'Owner'),(neighbor,tenant,'Neighbor'),(outside_owner,other,'Outside');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[manager,owner_admin,reader]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values
    (manager,'account',tenant,null),(owner_admin,'aircraft_owner',tenant,owner),(reader,'account',tenant,null);
  insert into public.user_roles(user_id,role_code) values(manager,'superadmin'),(owner_admin,'admin'),(reader,'financial');
  insert into public.aircraft(id,aircraft_type,registration,aircraft_owner_id,account_id,created_by,
    fuel_unit,maintenance_email,maintenance_contract,uses_aircraft_logbook)
    select id,'A320',reg,oid,aid,manager,'LB','qa@example.com','QA',false
    from (values(first_plane,'P1',owner,tenant),(second_plane,'P2',owner,tenant),
      (neighbor_plane,'P3',neighbor,tenant),(foreign_plane,'P4',outside_owner,other)) a(id,reg,oid,aid);

  set local role service_role;
  foreach bad in array array['[]'::jsonb,'null'::jsonb,'["ZZZZ"]'::jsonb,
      '["A320","A320"]'::jsonb,'"A320"'::jsonb] loop
    begin
      perform public.prepare_directory_invite(manager,address,jsonb_set(d,'{ratings}',bad));
      raise exception 'Invalid ratings accepted';
    exception when sqlstate 'J1803' then null; end;
  end loop;
  begin
    perform public.prepare_directory_invite(manager,address,d-'ratings');
    raise exception 'Pilot without ratings';
  exception when sqlstate 'J1803' then null; end;
  begin
    perform public.prepare_directory_invite(manager,address,d||'{"ratings":["AT45"]}');
    raise exception 'Invitation assigned incompatible aircraft';
  exception when sqlstate 'J1804' then null; end;
  foreach bad in array array[jsonb_build_array(neighbor_plane),jsonb_build_array(foreign_plane),
    jsonb_build_array(first_plane,first_plane),jsonb_build_array(gen_random_uuid())] loop
    begin
      perform public.prepare_directory_invite(manager,address,jsonb_set(d,'{aircraft}',bad));
      raise exception 'Invalid aircraft on invite';
    exception when sqlstate 'J1802' then null; end;
  end loop;
  begin
    perform public.prepare_directory_invite(manager,address,d||'{"codes":["technician"]}');
    raise exception 'Non-pilot assigned';
  exception when insufficient_privilege then null; end;
  ticket := public.prepare_directory_invite(owner_admin,address,d);
  reset role;
  insert into auth.users(id,email,raw_user_meta_data) values(pilot,address,jsonb_build_object('jet_invite',ticket));
  if (select count(*) from private.pilot_aircraft where user_id=pilot)<>2 then raise exception 'Invite missing aircraft'; end if;
  if (select count(*) from private.pilot_type_ratings where user_id=pilot)<>2 then raise exception 'Invite missing ratings'; end if;
  select revision into strict rev from public.users where id=pilot;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',reader::text,true);
  if public.user_directory()->'aircraft'<>'[]'::jsonb then raise exception 'Reader saw fleet'; end if;
  if exists(select from jsonb_array_elements(public.user_directory()->'rows') r where r->'ratings'<>'[]'::jsonb)
    then raise exception 'Reader saw ratings'; end if;
  begin
    delete from private.pilot_type_ratings where user_id=pilot;
    raise exception 'Direct rating access';
  exception when insufficient_privilege then null; end;
  begin
    delete from private.pilot_aircraft where user_id=pilot;
    raise exception 'Direct assignment access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.change_directory_user(pilot,rev,d,false);
    raise exception 'Reader changed pilot';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',owner_admin::text,true);
  directory := public.user_directory();
  if jsonb_array_length(directory->'aircraft')<>2 or not exists (
    select from jsonb_array_elements(directory->'rows') r where r->>'id'=pilot::text and (r->'aircraft') @> (d->'aircraft')
      and r->'ratings'=d->'ratings' and directory->'aircraftTypes' @> '["A320","AT45","B738"]'
  ) then raise exception 'Owner roster'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  if jsonb_array_length(public.user_directory()->'aircraft')<>3 then raise exception 'Account fleet'; end if;
  begin
    perform public.change_directory_user(pilot,rev,d||jsonb_build_object('owner',neighbor,'aircraft',array[neighbor_plane]),false);
    raise exception 'Forged organization changed pilot scope';
  exception when sqlstate 'J1802' then null; end;
  begin
    perform public.change_directory_user(pilot,rev,d||'{"ratings":["AT45"]}',false);
    raise exception 'Incompatible edit accepted';
  exception when sqlstate 'J1804' then null; end;
  perform public.change_directory_user(pilot,rev,d||'{"ratings":["AT45"],"aircraft":[]}',false);
  select r into strict bad from jsonb_array_elements(public.user_directory()->'rows') r where r->>'id'=pilot::text;
  if bad->'ratings'<>'["AT45"]' or bad->'aircraft'<>'[]' then raise exception 'Failed to remove aircraft with rating'; end if;
  rev := (bad->>'revision')::uuid;
  perform public.change_directory_user(pilot,rev,d||jsonb_build_object('aircraft',array[first_plane]),false);
  -- A matching owner, type and second crew role do not override the registration.
  begin
    perform public.change_schedule(second_plane,null,null,jsonb_build_object('kind','Flight',
      'details',jsonb_build_object('trip','One way','crew',array[pilot],'legs',
        '[{"from":{"id":3622},"to":{"id":3685},"date":"2026-12-28","time":"12:00",
          "reference":"Departure","passengers":[],"requirements":[]}]'::jsonb)),false);
    raise exception 'Pilot accepted on an unassigned aircraft of the same owner';
  exception when insufficient_privilege then null; end;
  begin
    perform public.change_directory_user(pilot,rev,d,false);
    raise exception 'Stale assignment edit accepted';
  exception when serialization_failure then null; end;
  reset role;
  if (select array_agg(aircraft_id) from private.pilot_aircraft where user_id=pilot) is distinct from array[first_plane]
    then raise exception 'Partial removal failed'; end if;
  update public.aircraft set aircraft_owner_id=neighbor where id=first_plane;
  if exists(select from private.pilot_aircraft where user_id=pilot) then raise exception 'Owner transfer retained assignment'; end if;
  select revision into strict rev from public.users where id=pilot;
  d := d||jsonb_build_object('aircraft',array[second_plane]);
  perform public.change_directory_user(pilot,rev,d,false);
  select revision into strict rev from public.users where id=pilot;
  perform public.change_directory_user(pilot,rev,d||'{"codes":["financial"],"ratings":[],"aircraft":[]}',false);
  if exists(select from private.pilot_type_ratings where user_id=pilot) then raise exception 'Role removal retained ratings'; end if;
  if exists(select from private.pilot_aircraft where user_id=pilot) then raise exception 'Role removal retained assignment'; end if;
  select revision into strict rev from public.users where id=pilot;
  perform public.change_directory_user(pilot,rev,d,false);
  select revision into strict rev from public.users where id=pilot;
  perform public.change_directory_user(pilot,rev,null,true);
  if exists(select from private.pilot_type_ratings where user_id=pilot) then raise exception 'User deletion retained ratings'; end if;
  if exists(select from private.pilot_aircraft where user_id=pilot) then raise exception 'User deletion retained assignment'; end if;
end;
$$;
rollback;
