-- Isolated fixtures. The transaction also rolls back on success.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  foreign_owner uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  dispatcher uuid := gen_random_uuid();
  combined uuid := gen_random_uuid();
  proprietor uuid := gen_random_uuid();
  jet uuid := gen_random_uuid();
  actor uuid;
  plane public.aircraft;
begin
  insert into public.accounts(id,account_name) values (tenant,'JET9 A'),(other,'JET9 B');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name)
    values (owner,tenant,'Test Owner'),(foreign_owner,other,'Outside');
  insert into auth.users(id,email_confirmed_at)
    select id,now() from unnest(array[member,outsider,dispatcher,combined,proprietor,jet]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values
    (member,'account',tenant,null),(outsider,'account',other,null),(dispatcher,'account',tenant,null),
    (combined,'account',tenant,null),(proprietor,'aircraft_owner',tenant,owner),(jet,'jetorg',null,null);
  insert into public.user_roles(user_id,role_code) values (dispatcher,'dispatcher'),(dispatcher,'admin'),
    (combined,'pilot'),(combined,'dispatcher'),(jet,'superadmin'),(member,'financial');
  perform set_config('request.jwt.claim.sub',member::text,true);
  set local role authenticated;
  if not (public.aircraft_access(true)->'owners' ? owner::text)
     or public.aircraft_access(true)->'owners' ? foreign_owner::text then raise exception 'Owner scope'; end if;
  insert into public.aircraft(aircraft_type,registration,aircraft_owner_id,fuel_unit,
    maintenance_email,maintenance_contract,uses_aircraft_logbook,engine_1_total_seconds)
    values ('C172','N927JQ',owner,'GL','jet9@example.com','QA',false,45000) returning * into plane;
  if plane.account_id is distinct from tenant or plane.created_by <> member::text or plane.owner_name <> 'Test Owner'
    then raise exception 'Incorrect insert scope'; end if;
  begin
    update public.aircraft set aircraft_owner_id=foreign_owner where id=plane.id;
    raise exception 'Invalid owner accepted';
  exception when foreign_key_violation then null; end;
  begin
    update public.aircraft set registration='CHANGED' where id=plane.id;
    raise exception 'Mutable registration';
  exception when insufficient_privilege then null; end;
  foreach actor in array array[outsider,dispatcher,proprietor,jet] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if actor <> outsider and public.aircraft_access(true) is not null then raise exception 'Unexpected access'; end if;
    if exists(select from public.aircraft where id=plane.id) then raise exception 'Leaked aircraft'; end if;
    update public.aircraft set seats=7 where id=plane.id;
    if found then raise exception 'Unauthorized edit'; end if;
    delete from public.aircraft where id=plane.id;
    if found then raise exception 'Unauthorized delete'; end if;
    begin
      insert into public.aircraft(aircraft_type,registration,aircraft_owner_id,fuel_unit,
        maintenance_email,maintenance_contract,uses_aircraft_logbook)
        values ('C172','N927QR',owner,'GL','jet9@example.com','QA',false);
      raise exception 'Unauthorized insert';
    exception when insufficient_privilege or foreign_key_violation then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',combined::text,true);
  update public.aircraft set seats=4 where id=plane.id and revision=plane.revision;
  if not found then raise exception 'Pilot + Dispatcher denied'; end if;
  delete from public.aircraft where id=plane.id and revision=plane.revision;
  if found then raise exception 'Stale version deleted'; end if;
  perform set_config('request.jwt.claim.sub',member::text,true);
  delete from public.aircraft where id=plane.id and seats=4 and engine_1_total_seconds=45000;
  if not found then raise exception 'Missing saved changes'; end if;
  reset role;
end;
$$;
rollback;
