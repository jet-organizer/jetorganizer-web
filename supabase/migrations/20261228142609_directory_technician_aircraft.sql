-- JET-12. The directory and the standalone RPC share validation and replacement.
-- A null member validates a reservation before Auth creates the profile.
create function private.replace_technician_aircraft(member uuid, tenant uuid, planes uuid[])
returns void language plpgsql set search_path = '' as $$
declare
  matched integer;
begin
  perform from public.aircraft where id=any(planes) and account_id=tenant order by id for share;
  get diagnostics matched = row_count;
  if matched <> cardinality(planes) then raise invalid_parameter_value; end if;
  if member is null then return; end if;
  delete from private.technician_aircraft where user_id=member and not (aircraft_id=any(planes));
  insert into private.technician_aircraft(user_id,aircraft_id)
    select member, unnest(planes) on conflict do nothing;
end;
$$;

-- Called only after check_directory_write has verified manager level, target,
-- revision and role grants. Use the reservation actor during Auth inserts.
create function private.set_directory_aircraft(actor_id uuid, member uuid, d jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  tenant uuid;
  kind text;
  planes uuid[];
begin
  perform private.set_pilot_aircraft(member,d);
  -- Older clients and managers outside Account omit this field. Only an
  -- explicit empty list or removing the role clears technical assignments.
  if not (d ? 'technicianAircraft') then return; end if;
  if member is null then
    tenant := (d->>'account')::uuid;
    kind := d->>'type';
  else
    select account_id,user_type into strict tenant,kind from public.users where id=member;
  end if;
  if kind is distinct from 'account' or not (d->'codes' ? 'technician')
    or not exists (select from public.users where id=actor_id and user_type='account' and account_id=tenant)
    then raise insufficient_privilege; end if;
  begin
    if jsonb_typeof(d->'technicianAircraft') <> 'array' then raise invalid_parameter_value; end if;
    planes := array(select jsonb_array_elements_text(d->'technicianAircraft')::uuid);
    perform private.replace_technician_aircraft(member,tenant,planes);
  exception when invalid_parameter_value or invalid_text_representation then
    raise exception 'Invalid technician aircraft' using errcode='J1802';
  end;
end;
$$;

revoke all on function private.replace_technician_aircraft(uuid,uuid,uuid[]),
  private.set_directory_aircraft(uuid,uuid,jsonb) from public,anon,authenticated,service_role;

create or replace function private.technician_assignments(member uuid, expected_revision uuid, planes uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor jsonb;
  target public.users;
begin
  if planes is not null then perform pg_advisory_xact_lock(18261227); end if;
  actor := private.directory_access();
  if actor is null or actor->>'type' <> 'account' or actor->>'level' not in ('admin','superadmin')
    then raise insufficient_privilege; end if;
  select * into target from public.users u where u.id = member and u.user_type = 'account'
    and u.account_id = (actor->>'account')::uuid;
  if not found or not exists (select from public.user_roles where user_id=member and role_code='technician')
    or (actor->>'level' <> 'superadmin' and exists (
      select from public.user_roles where user_id=member and role_code='superadmin'))
    then raise insufficient_privilege; end if;

  if planes is not null then
    if target.revision is distinct from expected_revision then raise serialization_failure; end if;
    perform private.replace_technician_aircraft(member,target.account_id,planes);
    update public.users set revision=gen_random_uuid() where id=member and revision=expected_revision
      returning revision into target.revision;
    if not found then raise serialization_failure; end if;
  end if;
  return jsonb_build_object('revision',target.revision,'aircraft',array(
    select a.id from private.technician_aircraft t join public.aircraft a on a.id=t.aircraft_id
    where t.user_id=member and a.account_id=target.account_id order by a.id));
end;
$$;

create or replace function private.user_directory()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor jsonb := private.directory_access();
  manager boolean := actor->>'level' in ('admin','superadmin');
  technical boolean := manager and actor->>'type'='account';
begin
  if actor is null or actor->>'level' = 'denied' then
    raise insufficient_privilege;
  end if;
  return jsonb_build_object(
    'canAssignTechnicianAircraft', technical,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'revision', u.revision, 'first', u.first_name, 'last', u.last_name,
        'name', coalesce(nullif(u.full_name,''), nullif(concat_ws(' ',u.first_name,u.last_name),''), au.email),
        'email', au.email, 'phone', coalesce(u.phone_international_number,''),
        'type', u.user_type, 'account', u.account_id, 'owner', u.aircraft_owner_id,
        'organization', coalesce(o.aircraft_owner_name,a.account_name,'JetOrganizer'),
        'createdAt', u.created_at, 'status', u.status, 'pending', au.email_confirmed_at is null,
        'ratings', array(select t.aircraft_type from private.pilot_type_ratings t
          where manager and t.user_id=u.id order by t.aircraft_type),
        'aircraft', array(select p.aircraft_id from private.pilot_aircraft p
          where manager and p.user_id=u.id order by p.aircraft_id),
        'technicianAircraft', array(
          select t.aircraft_id from private.technician_aircraft t join public.aircraft plane on plane.id=t.aircraft_id
          where technical and u.user_type='account' and t.user_id=u.id and plane.account_id=u.account_id
            and (actor->>'level'='superadmin' or not exists (
              select from public.user_roles where user_id=u.id and role_code='superadmin'))
          order by t.aircraft_id),
        'codes', array(select role_code from public.user_roles where user_id=u.id order by role_code)
      ) order by u.created_at desc,u.id)
      from public.users u join auth.users au on au.id=u.id
      left join public.accounts a on a.id=u.account_id
      left join public.aircraft_owners o on o.id=u.aircraft_owner_id
      where private.in_directory(actor,u.account_id,u.aircraft_owner_id)
    ),'[]'),
    'aircraft', coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'registration',a.registration,'type',a.aircraft_type,'account',a.account_id,
        'owner',a.aircraft_owner_id,'ownerName',o.aircraft_owner_name) order by a.registration)
      from public.aircraft a join public.aircraft_owners o on o.id=a.aircraft_owner_id and o.account_id=a.account_id
      where manager and private.in_directory(actor,a.account_id,a.aircraft_owner_id)),'[]'),
    'aircraftTypes', array(select aircraft_type from public.aircraft_types where manager order by aircraft_type),
    'roles', (select jsonb_object_agg(code,display_name) from public.roles),
    'accounts', coalesce((select jsonb_object_agg(id,account_name) from public.accounts
      where manager and actor->>'type'='jetorg' and status='active'),'{}'),
    'owners', coalesce((select jsonb_object_agg(id,aircraft_owner_name) from public.aircraft_owners
      where manager and actor->>'type'='account' and account_id=(actor->>'account')::uuid and status='active'),'{}')
  );
end;
$$;

create or replace function private.change_directory_user(target_id uuid, expected_revision uuid, details jsonb, remove_user boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_directory_write(auth.uid(),target_id,expected_revision,details,
    case when remove_user then 'delete' else 'edit' end);
  if remove_user then
    -- Delete in the same transaction as the role check. The existing FK
    -- cascades to the profile and roles. Storage ownership may block deletion.
    delete from auth.users where id=target_id;
    return;
  end if;
  update public.users set first_name=details->>'first',last_name=details->>'last',
    full_name=concat_ws(' ',details->>'first',details->>'last'),
    phone_international_number=details->>'phone', phone_country_code=details->>'country',
    phone_national_number=details->>'national', status=details->>'status', revision=gen_random_uuid()
    where id=target_id;
  delete from public.user_roles where user_id=target_id and not (details->'codes' ? role_code);
  insert into public.user_roles(user_id,role_code)
    select target_id,jsonb_array_elements_text(details->'codes') on conflict do nothing;
  perform private.set_directory_aircraft(auth.uid(),target_id,details);
end;
$$;

create or replace function private.prepare_directory_invite(actor_id uuid, address text, details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  token uuid;
begin
  perform private.check_directory_write(actor_id,null,null,details,'invite');
  perform private.set_directory_aircraft(actor_id,null,details);
  if exists(select from auth.users where lower(email)=lower(address)) then raise unique_violation; end if;
  delete from private.directory_invites where expires_at<=now();
  insert into private.directory_invites(actor,email,details) values(actor_id,lower(address),details)
    returning ticket into token;
  return token;
end;
$$;

create or replace function private.attach_invited_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  reservation private.directory_invites;
  d jsonb;
begin
  perform pg_advisory_xact_lock(18261227);
  delete from private.directory_invites
    where ticket=(new.raw_user_meta_data->>'jet_invite')::uuid and email=lower(new.email) and expires_at>now()
    returning * into reservation;
  if not found then raise insufficient_privilege; end if;
  d := reservation.details;
  perform private.check_directory_write(reservation.actor,null,null,d,'invite');
  insert into public.users(id,user_type,account_id,aircraft_owner_id,first_name,last_name,full_name,
    phone_international_number,phone_country_code,phone_national_number,created_by,current_logbook_number)
  values(new.id,d->>'type',(d->>'account')::uuid,(d->>'owner')::uuid,d->>'first',d->>'last',
    concat_ws(' ',d->>'first',d->>'last'),d->>'phone',d->>'country',d->>'national',reservation.actor,
    case when private.directory_actor(reservation.actor)->>'type'='account' then 1 end);
  insert into public.user_roles(user_id,role_code) select new.id,jsonb_array_elements_text(d->'codes');
  perform private.set_directory_aircraft(reservation.actor,new.id,d);
  return new;
end;
$$;
