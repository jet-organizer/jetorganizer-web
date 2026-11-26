create table public.account_settings (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  logbook_logo_source text not null check (logbook_logo_source in ('account', 'aircraft_owner')),
  currency text check (currency ~ '^[A-Z]{3}$'),
  dispatch_service text not null check (dispatch_service in ('self_service', 'external', 'platform', 'nothing')),
  dispatch_plan text check (dispatch_plan in ('all_inclusive', 'pay_per_use')),
  aircraft_management_company boolean not null,
  charter boolean not null,
  invoices boolean not null,
  current_invoice_number integer check (current_invoice_number > 0),
  invoice_remark text,
  passengers_logbook boolean not null,
  separate_day_night boolean not null,
  landing_window_days integer not null check (landing_window_days > 0),
  total_landings integer check (total_landings >= 0),
  takeoff_day integer check (takeoff_day >= 0),
  takeoff_night integer check (takeoff_night >= 0),
  landing_day integer check (landing_day >= 0),
  landing_night integer check (landing_night >= 0),
  sic_landing_currency boolean not null,
  can_act_as_pilot_flying boolean not null,
  check (invoices or (current_invoice_number is null and invoice_remark is null)),
  check (
    (separate_day_night and total_landings is null)
    or (not separate_day_night and takeoff_day is null and takeoff_night is null and landing_day is null and landing_night is null)
  ),
  check (not (sic_landing_currency and can_act_as_pilot_flying))
);

alter table public.account_settings enable row level security;
revoke all on table public.account_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.account_settings to service_role;

create function private.is_account_superadmin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.users u
    join public.user_roles r on r.user_id = u.id
    where u.id = (select auth.uid()) and u.status = 'active'
      and u.user_type = 'jetorg' and r.role_code = 'superadmin'
  );
$$;

create function private.create_managed_account(target_id uuid, details jsonb, settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  creator_id uuid := auth.uid();
  account public.accounts;
  configuration public.account_settings;
begin
  if not private.is_account_superadmin() then
    raise exception 'Only JetOrganizer superadmins can create accounts' using errcode = '42501';
  end if;

  select a.* into account from public.accounts a where a.id = target_id and a.created_by = creator_id;
  if found then
    return jsonb_build_object('id', target_id, 'logo_path', account.logo_path);
  end if;

  account := jsonb_populate_record(null::public.accounts, details);
  configuration := jsonb_populate_record(null::public.account_settings, settings);
  configuration.account_id := target_id;

  if account.is_company is null or account.is_person is null or account.is_company = account.is_person
    or (account.is_company and nullif(btrim(account.company_name), '') is null)
    or (account.is_person and (nullif(btrim(account.first_name), '') is null or nullif(btrim(account.last_name), '') is null))
    or nullif(btrim(account.contact_first_name), '') is null or nullif(btrim(account.contact_last_name), '') is null
    or coalesce(account.contact_email, '') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or coalesce(account.phone_international_number, '') !~ '^[+][1-9][0-9]{4,14}$'
  then
    raise exception 'Invalid account information' using errcode = '22023';
  end if;

  if account.logo_path is not null and not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'account-logos' and o.name = account.logo_path and o.owner_id = creator_id::text
  ) then
    raise exception 'Account logo is unavailable' using errcode = '22023';
  end if;

  insert into public.accounts (
    id, account_name, company_name, first_name, last_name, is_company, is_person,
    contact_first_name, contact_last_name, contact_email,
    phone_country_code, phone_international_number, phone_national_number,
    address_line_1, address_line_2, city, state, postal_code, country,
    billing_same_as_address, billing_address_line_1, billing_address_line_2,
    billing_city, billing_state, billing_postal_code, billing_country, brand_color, logo_path, created_by
  ) values (
    target_id, case when account.is_company then btrim(account.company_name)
      else btrim(account.first_name) || ' ' || btrim(account.last_name) end,
    account.company_name, account.first_name, account.last_name, account.is_company, account.is_person,
    account.contact_first_name, account.contact_last_name, account.contact_email,
    account.phone_country_code, account.phone_international_number, account.phone_national_number,
    account.address_line_1, account.address_line_2, account.city, account.state, account.postal_code, account.country,
    coalesce(account.billing_same_as_address, false),
    case when account.billing_same_as_address then account.address_line_1 else account.billing_address_line_1 end,
    case when account.billing_same_as_address then account.address_line_2 else account.billing_address_line_2 end,
    case when account.billing_same_as_address then account.city else account.billing_city end,
    case when account.billing_same_as_address then account.state else account.billing_state end,
    case when account.billing_same_as_address then account.postal_code else account.billing_postal_code end,
    case when account.billing_same_as_address then account.country else account.billing_country end,
    account.brand_color, account.logo_path, creator_id
  ) on conflict (id) do nothing;

  if not found then
    select a.* into account from public.accounts a where a.id = target_id and a.created_by = creator_id;
    if not found then
      raise exception 'Account identifier is already in use' using errcode = '23505';
    end if;
    return jsonb_build_object('id', target_id, 'logo_path', account.logo_path);
  end if;

  insert into public.account_settings select (configuration).*;
  return jsonb_build_object('id', target_id, 'logo_path', account.logo_path);
end;
$$;

create function private.list_managed_accounts()
returns table (
  id uuid, account_name text, contact_name text, contact_email text,
  is_company boolean, is_person boolean, created_at timestamptz, status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.account_name, concat_ws(' ', a.contact_first_name, a.contact_last_name),
    a.contact_email, a.is_company, a.is_person, a.created_at, a.status
  from public.accounts a
  where (select private.is_account_superadmin())
  order by a.account_name, a.id;
$$;

create function private.is_unassigned_account_logo(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_account_superadmin()
    and not exists (select 1 from public.accounts a where a.logo_path = object_name);
$$;

create function public.create_managed_account(target_id uuid, details jsonb, settings jsonb)
returns jsonb
language sql
set search_path = ''
as $$
  select private.create_managed_account(target_id, details, settings);
$$;

create function public.list_managed_accounts()
returns table (
  id uuid, account_name text, contact_name text, contact_email text,
  is_company boolean, is_person boolean, created_at timestamptz, status text
)
language sql
stable
set search_path = ''
as $$
  select * from private.list_managed_accounts();
$$;

revoke all on function private.is_account_superadmin(), private.create_managed_account(uuid, jsonb, jsonb),
  private.list_managed_accounts(), private.is_unassigned_account_logo(text),
  public.create_managed_account(uuid, jsonb, jsonb), public.list_managed_accounts() from public, anon;
grant execute on function private.is_account_superadmin(), private.create_managed_account(uuid, jsonb, jsonb),
  private.list_managed_accounts(), private.is_unassigned_account_logo(text),
  public.create_managed_account(uuid, jsonb, jsonb), public.list_managed_accounts() to authenticated;

create policy account_logos_provision_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'account-logos'
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.](png|jpg|webp)$'
  and (select private.is_account_superadmin())
);

create policy account_logos_provision_select
on storage.objects for select to authenticated
using (
  bucket_id = 'account-logos' and owner_id = (select auth.uid())::text
  and (select private.is_account_superadmin())
);

create policy account_logos_provision_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'account-logos' and owner_id = (select auth.uid())::text
  and private.is_unassigned_account_logo(name)
);
