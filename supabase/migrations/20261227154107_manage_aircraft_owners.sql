alter table public.aircraft_owners
  add column brand_color text check (brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column logo_path text check (
    logo_path ~ ('^' || account_id::text || '/' || id::text || '/[0-9a-f-]{36}[.](png|jpg|webp)$')
  ),
  add column revision uuid not null default gen_random_uuid();

-- The menu and the right to access data are separate decisions.
create function private.aircraft_owner_access()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'menu', case
      when u.user_type = 'jetorg' then 'owners'
      when u.user_type = 'account' and a.id is not null then
        case when s.aircraft_management_company is false then 'users' else 'owners' end
      else 'hidden' end,
    'accountId', case when u.user_type = 'account' then a.id end,
    'canRead', case
      when u.user_type = 'jetorg' then private.is_account_superadmin()
      when u.user_type = 'account' and a.id is not null then s.aircraft_management_company is not false
      else false end,
    'canManage', case
      when u.user_type = 'jetorg' then private.is_account_superadmin()
      when u.user_type = 'account' and a.id is not null and s.aircraft_management_company is not false
        then exists (select from public.user_roles r where r.user_id = u.id and r.role_code in ('admin','superadmin'))
      else false end
  )
  from public.users u
  left join public.accounts a on a.id = u.account_id and a.status = 'active'
  left join public.account_settings s on s.account_id = a.id
  where u.id = (select auth.uid()) and u.status = 'active';
$$;

create function private.aircraft_owner_accounts()
returns table(id uuid, name text) language sql stable security definer set search_path = ''
as $$
  with scope as materialized (select private.aircraft_owner_access() as permissions)
  select a.id, a.account_name from public.accounts a cross join scope
  where a.status = 'active' and (permissions->>'canRead')::boolean
    and (permissions->>'accountId' is null or a.id = (permissions->>'accountId')::uuid)
  order by a.account_name, a.id;
$$;

grant select on public.aircraft_owners to authenticated;
create policy aircraft_owner_directory on public.aircraft_owners for select to authenticated
  using (account_id in (select id from private.aircraft_owner_accounts()));

create function private.can_manage_aircraft_owners(target_account uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((private.aircraft_owner_access()->>'canManage')::boolean, false)
    and exists (select from private.aircraft_owner_accounts() where id = target_account);
$$;

-- Writes use the caller's scope even when invoked directly through PostgREST.
create function private.save_aircraft_owner(target_id uuid, target_account uuid, expected_revision uuid, details jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  incoming public.aircraft_owners;
  previous public.aircraft_owners;
begin
  if not private.can_manage_aircraft_owners(target_account) then
    raise exception 'Owner management denied' using errcode = '42501';
  end if;
  incoming := jsonb_populate_record(null::public.aircraft_owners, details);
  if expected_revision is not null then
    select * into previous from public.aircraft_owners
      where id = target_id and account_id = target_account and revision = expected_revision for update;
    if not found then
      raise exception 'Owner changed' using errcode = '40001';
    end if;
    if incoming.contact_email is distinct from previous.contact_email then
      raise exception 'Contact email cannot change' using errcode = '22023';
    end if;
    if not (details ? 'logo_path') then incoming.logo_path := previous.logo_path; end if;
  end if;

  if incoming.is_company is null or incoming.is_person is null or incoming.is_company = incoming.is_person
    or (incoming.is_company and nullif(btrim(details->>'company_name'), '') is null)
    or (incoming.is_person and (nullif(btrim(incoming.first_name),'') is null or nullif(btrim(incoming.last_name),'') is null))
    or nullif(btrim(incoming.contact_first_name),'') is null or nullif(btrim(incoming.contact_last_name),'') is null
    or coalesce(incoming.contact_email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or coalesce(incoming.phone_international_number,'') !~ '^[+][1-9][0-9]{4,14}$'
  then raise exception 'Invalid owner details' using errcode = '22023'; end if;

  if incoming.logo_path is not null and incoming.logo_path is distinct from previous.logo_path and not exists (
    select from storage.objects o where o.bucket_id = 'aircraft-owner-logos'
      and o.name = incoming.logo_path and o.owner_id = auth.uid()::text
  ) then raise exception 'Invalid owner logo' using errcode = '22023'; end if;

  incoming.id := target_id;
  incoming.account_id := target_account;
  incoming.revision := gen_random_uuid();
  incoming.status := coalesce(previous.status, 'active');
  incoming.created_by := case when expected_revision is null then auth.uid() else previous.created_by end;
  incoming.created_at := coalesce(previous.created_at, now());
  if incoming.is_company then
    incoming.aircraft_owner_name := btrim(details->>'company_name');
    incoming.first_name := null;
    incoming.last_name := null;
  else
    incoming.aircraft_owner_name := btrim(incoming.first_name) || ' ' || btrim(incoming.last_name);
  end if;
  if incoming.billing_same_as_address then
    incoming.billing_address_line_1 := incoming.address_line_1;
    incoming.billing_address_line_2 := incoming.address_line_2;
    incoming.billing_city := incoming.city;
    incoming.billing_state := incoming.state;
    incoming.billing_country := incoming.country;
    incoming.billing_postal_code := incoming.postal_code;
  end if;

  if expected_revision is null then
    insert into public.aircraft_owners select (incoming).*;
  else
    update public.aircraft_owners set
      aircraft_owner_name = incoming.aircraft_owner_name, first_name = incoming.first_name, last_name = incoming.last_name,
      is_company = incoming.is_company, is_person = incoming.is_person,
      contact_first_name = incoming.contact_first_name, contact_last_name = incoming.contact_last_name,
      phone_country_code = incoming.phone_country_code, phone_international_number = incoming.phone_international_number,
      phone_national_number = incoming.phone_national_number, address_line_1 = incoming.address_line_1,
      address_line_2 = incoming.address_line_2, city = incoming.city, state = incoming.state,
      postal_code = incoming.postal_code, country = incoming.country,
      billing_same_as_address = incoming.billing_same_as_address,
      billing_address_line_1 = incoming.billing_address_line_1, billing_address_line_2 = incoming.billing_address_line_2,
      billing_city = incoming.billing_city, billing_state = incoming.billing_state,
      billing_country = incoming.billing_country, billing_postal_code = incoming.billing_postal_code,
      brand_color = incoming.brand_color, logo_path = incoming.logo_path, revision = incoming.revision
    where id = target_id;
  end if;
  return jsonb_build_object('id', target_id, 'previous_logo', previous.logo_path, 'logo_path', incoming.logo_path);
end;
$$;

create function private.delete_aircraft_owner(target_id uuid, target_account uuid, expected_revision uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  old_logo text;
begin
  if not private.can_manage_aircraft_owners(target_account) then
    raise exception 'Owner management denied' using errcode = '42501';
  end if;
  -- Existing composite foreign keys reject deletion while an aircraft or user is linked.
  delete from public.aircraft_owners where id = target_id and account_id = target_account
    and revision = expected_revision returning logo_path into old_logo;
  if not found then raise exception 'Owner changed' using errcode = '40001'; end if;
  return jsonb_build_object('id', target_id, 'previous_logo', old_logo);
end;
$$;

create function public.aircraft_owner_access()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.aircraft_owner_access(); $$;

create function public.aircraft_owner_accounts()
returns table(id uuid, name text) language sql stable security invoker set search_path = ''
as $$ select * from private.aircraft_owner_accounts(); $$;

create function public.save_aircraft_owner(target_id uuid, target_account uuid, expected_revision uuid, details jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.save_aircraft_owner(target_id, target_account, expected_revision, details); $$;

create function public.delete_aircraft_owner(target_id uuid, target_account uuid, expected_revision uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.delete_aircraft_owner(target_id, target_account, expected_revision); $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('aircraft-owner-logos', 'aircraft-owner-logos', false, 786432, array['image/png','image/jpeg','image/webp']);

create function private.can_manage_owner_logo(object_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case when object_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](png|jpg|webp)$'
    then private.can_manage_aircraft_owners(split_part(object_name, '/', 1)::uuid)
    else false end;
$$;

create policy owner_logo_select on storage.objects for select to authenticated
  using (bucket_id = 'aircraft-owner-logos' and private.can_manage_owner_logo(name));

create policy owner_logo_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'aircraft-owner-logos' and private.can_manage_owner_logo(name));

create policy owner_logo_delete on storage.objects for delete to authenticated
  using (bucket_id = 'aircraft-owner-logos' and private.can_manage_owner_logo(name)
    and not exists (select from public.aircraft_owners o where o.logo_path = objects.name));

revoke all on function private.aircraft_owner_access(), private.aircraft_owner_accounts(),
  private.can_manage_aircraft_owners(uuid), private.can_manage_owner_logo(text),
  private.save_aircraft_owner(uuid,uuid,uuid,jsonb), private.delete_aircraft_owner(uuid,uuid,uuid),
  public.aircraft_owner_access(), public.aircraft_owner_accounts(),
  public.save_aircraft_owner(uuid,uuid,uuid,jsonb), public.delete_aircraft_owner(uuid,uuid,uuid)
  from public, anon;

grant execute on function private.aircraft_owner_access(), private.aircraft_owner_accounts(),
  private.can_manage_aircraft_owners(uuid), private.can_manage_owner_logo(text),
  private.save_aircraft_owner(uuid,uuid,uuid,jsonb), private.delete_aircraft_owner(uuid,uuid,uuid),
  public.aircraft_owner_access(), public.aircraft_owner_accounts(),
  public.save_aircraft_owner(uuid,uuid,uuid,jsonb), public.delete_aircraft_owner(uuid,uuid,uuid)
  to authenticated;
