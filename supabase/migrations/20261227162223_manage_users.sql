-- Preserve the existing self-only RLS policies. Directory access uses a
-- narrower projection, including the email from Auth, never raw Auth records.
alter table public.users add column revision uuid not null default gen_random_uuid();

create function private.directory_actor(actor uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', u.id, 'type', u.user_type, 'account', u.account_id, 'owner', u.aircraft_owner_id,
    'level', case
      when u.user_type <> 'jetorg' and r.codes && array['pilot','dispatcher'] then 'denied'
      when 'superadmin' = any(r.codes) then 'superadmin'
      when 'admin' = any(r.codes) then 'admin'
      else 'reader' end
  )
  from public.users u
  join auth.users au on au.id = u.id and au.email_confirmed_at is not null
  left join public.accounts a on a.id = u.account_id
  left join public.aircraft_owners o on o.id = u.aircraft_owner_id
  cross join lateral (select array_agg(role_code) codes from public.user_roles where user_id = u.id) r
  where u.id = actor and u.status = 'active'
    and (u.account_id is null or a.status = 'active')
    and (u.aircraft_owner_id is null or o.status = 'active')
    and (au.banned_until is null or au.banned_until < now());
$$;

create function private.directory_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.directory_actor(auth.uid());
$$;
create function public.directory_access()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.directory_access();
$$;

create function private.in_directory(actor jsonb, account uuid, owner uuid)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(actor->>'level' in ('reader','admin','superadmin') and
    (actor->>'type' = 'jetorg' or
      (account = (actor->>'account')::uuid and
        (actor->>'type' = 'account' or owner = (actor->>'owner')::uuid))), false);
$$;

create function private.user_directory()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor jsonb := private.directory_access();
  manager boolean := actor->>'level' in ('admin','superadmin');
begin
  if actor is null or actor->>'level' = 'denied' then
    raise insufficient_privilege;
  end if;
  return jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'revision', u.revision, 'first', u.first_name, 'last', u.last_name,
        'name', coalesce(nullif(u.full_name,''), nullif(concat_ws(' ',u.first_name,u.last_name),''), au.email),
        'email', au.email, 'phone', coalesce(u.phone_international_number,''),
        'type', u.user_type, 'account', u.account_id, 'owner', u.aircraft_owner_id,
        'organization', coalesce(o.aircraft_owner_name,a.account_name,'JetOrganizer'),
        'createdAt', u.created_at, 'status', u.status, 'pending', au.email_confirmed_at is null,
        'codes', array(select role_code from public.user_roles where user_id=u.id order by role_code)
      ) order by u.created_at desc,u.id)
      from public.users u join auth.users au on au.id=u.id
      left join public.accounts a on a.id=u.account_id
      left join public.aircraft_owners o on o.id=u.aircraft_owner_id
      where private.in_directory(actor,u.account_id,u.aircraft_owner_id)
    ),'[]'),
    'roles', (select jsonb_object_agg(code,display_name) from public.roles),
    'accounts', coalesce((select jsonb_object_agg(id,account_name) from public.accounts
      where manager and actor->>'type'='jetorg' and status='active'),'{}'),
    'owners', coalesce((select jsonb_object_agg(id,aircraft_owner_name) from public.aircraft_owners
      where manager and actor->>'type'='account' and account_id=(actor->>'account')::uuid and status='active'),'{}')
  );
end;
$$;
create function public.user_directory()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.user_directory();
$$;

-- Serialize administrative decisions so two managers cannot concurrently
-- remove the last effective superadmin or write with a stale role.
create function private.check_directory_write(actor_id uuid, target_id uuid, expected_revision uuid,
  details jsonb, operation text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor jsonb;
  previous public.users;
  kind text := details->>'type';
  account uuid := (details->>'account')::uuid;
  owner uuid := (details->>'owner')::uuid;
  codes text[] := array(select jsonb_array_elements_text(details->'codes'));
  was_super boolean;
begin
  perform pg_advisory_xact_lock(18261227);
  actor := private.directory_actor(actor_id);
  if actor is null or actor->>'level' not in ('admin','superadmin') then
    raise insufficient_privilege;
  end if;
  if operation = 'invite' then
    if not private.in_directory(actor,account,owner) or not coalesce(
      (kind = 'jetorg' and actor->>'type'='jetorg' and account is null and owner is null)
      or (kind = 'account' and actor->>'type' in ('jetorg','account') and owner is null and account is not null)
      or (kind = 'aircraft_owner' and actor->>'type' in ('account','aircraft_owner') and owner is not null and account is not null),
      false) then raise insufficient_privilege; end if;
    if account is not null then
      perform from public.accounts where id=account and status='active' for share;
      if not found then raise insufficient_privilege; end if;
    end if;
    if owner is not null then
      perform from public.aircraft_owners where id=owner and account_id=account and status='active' for share;
      if not found then raise insufficient_privilege; end if;
    end if;
  else
    select * into previous from public.users where id=target_id for update;
    if not found or not private.in_directory(actor,previous.account_id,previous.aircraft_owner_id)
      then raise insufficient_privilege; end if;
    if previous.revision is distinct from expected_revision then raise serialization_failure; end if;
    was_super := exists(select from public.user_roles where user_id=target_id and role_code='superadmin');
    if (operation='delete' and (actor_id=target_id or actor->>'level'<>'superadmin'))
      or (was_super and actor->>'level'<>'superadmin') then raise insufficient_privilege; end if;
    if was_super and previous.status='active' and
      (operation='delete' or details->>'status'='inactive' or not ('superadmin'=any(codes))
        or (previous.user_type<>'jetorg' and codes && array['pilot','dispatcher']))
      and not exists (
        select from public.users u where u.id<>target_id and u.user_type=previous.user_type
          and u.account_id is not distinct from previous.account_id
          and u.aircraft_owner_id is not distinct from previous.aircraft_owner_id
          and private.directory_actor(u.id)->>'level'='superadmin'
      ) then raise exception 'Last superadmin' using errcode='J1801'; end if;
    if operation='delete' then return; end if;
    if actor_id=target_id and (details->>'status' <> 'active' or
      (actor->>'type'<>'jetorg' and codes && array['pilot','dispatcher'])) then raise insufficient_privilege; end if;
  end if;
  if actor->>'level'<>'superadmin' and 'superadmin'=any(codes) then raise insufficient_privilege; end if;
  if not coalesce(length(btrim(details->>'first')) between 1 and 100
    and length(btrim(details->>'last')) between 1 and 100
    and details->>'phone' ~ '^[+][1-9][0-9]{6,14}$'
    and details->>'status' in ('active','inactive')
    and cardinality(codes)>0 and cardinality(codes)=(select count(*) from public.roles where code=any(codes)),false)
    then raise invalid_parameter_value; end if;
end;
$$;

create function private.change_directory_user(target_id uuid, expected_revision uuid, details jsonb, remove_user boolean)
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
  delete from public.user_roles where user_id=target_id;
  insert into public.user_roles(user_id,role_code) select target_id,jsonb_array_elements_text(details->'codes');
end;
$$;
create function public.change_directory_user(target_id uuid, expected_revision uuid, details jsonb, remove_user boolean)
returns void language sql security invoker set search_path = '' as $$
  select private.change_directory_user(target_id,expected_revision,details,remove_user);
$$;

-- Only the trusted invitation action can reserve an address. The trigger
-- receives an opaque one-use reference, never roles from user metadata.
create table private.directory_invites (
  ticket uuid primary key default gen_random_uuid(),
  email text not null unique,
  actor uuid not null references auth.users(id) on delete cascade,
  details jsonb not null,
  expires_at timestamptz not null default now() + interval '5 minutes'
);
create index directory_invites_actor_idx on private.directory_invites(actor);
alter table private.directory_invites enable row level security;
revoke all on private.directory_invites from public,anon,authenticated;

create function private.prepare_directory_invite(actor_id uuid, address text, details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  token uuid;
begin
  perform private.check_directory_write(actor_id,null,null,details,'invite');
  if exists(select from auth.users where lower(email)=lower(address)) then raise unique_violation; end if;
  delete from private.directory_invites where expires_at<=now();
  insert into private.directory_invites(actor,email,details) values(actor_id,lower(address),details)
    returning ticket into token;
  return token;
end;
$$;
create function private.cancel_directory_invite(token uuid)
returns void language sql security definer set search_path = '' as $$
  delete from private.directory_invites where ticket=token;
$$;
create function public.prepare_directory_invite(actor_id uuid, address text, details jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.prepare_directory_invite(actor_id,address,details);
$$;
create function public.cancel_directory_invite(token uuid)
returns void language sql security invoker set search_path = '' as $$
  select private.cancel_directory_invite(token);
$$;

create function private.attach_invited_user()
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
  return new;
end;
$$;
create trigger jet_attach_invited_user after insert on auth.users
  for each row when (new.raw_user_meta_data ? 'jet_invite') execute function private.attach_invited_user();

revoke all on function private.directory_actor(uuid), private.in_directory(jsonb,uuid,uuid),
  private.check_directory_write(uuid,uuid,uuid,jsonb,text), private.attach_invited_user(),
  private.directory_access(), public.directory_access(), private.user_directory(), public.user_directory(),
  private.change_directory_user(uuid,uuid,jsonb,boolean), public.change_directory_user(uuid,uuid,jsonb,boolean),
  private.prepare_directory_invite(uuid,text,jsonb), public.prepare_directory_invite(uuid,text,jsonb),
  private.cancel_directory_invite(uuid), public.cancel_directory_invite(uuid)
  from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.prepare_directory_invite(uuid,text,jsonb), public.prepare_directory_invite(uuid,text,jsonb),
  private.cancel_directory_invite(uuid), public.cancel_directory_invite(uuid) to service_role;
grant execute on function private.directory_access(), public.directory_access(),
  private.user_directory(), public.user_directory(),
  private.change_directory_user(uuid,uuid,jsonb,boolean), public.change_directory_user(uuid,uuid,jsonb,boolean)
  to authenticated;
