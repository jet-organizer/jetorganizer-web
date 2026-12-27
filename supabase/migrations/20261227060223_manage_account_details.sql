-- Keep the directory summary lightweight. Load details only for the selected account.
create function private.get_managed_account(target_id uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'account', to_jsonb(a) - 'created_by',
    'settings', to_jsonb(s) - 'account_id',
    'revision', a.xmin::text || ':' || s.xmin::text
  )
  from public.accounts a join public.account_settings s on s.account_id = a.id
  where a.id = target_id and (select private.is_account_superadmin());
$$;

-- Lock both rows so an edit cannot overwrite another administrator's changes.
create function private.update_managed_account(target_id uuid, revision text, details jsonb, settings jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.accounts;
  s public.account_settings;
  previous_logo text;
  current_revision text;
begin
  if not private.is_account_superadmin() then
    raise exception 'Account management requires a JetOrg superadmin' using errcode = '42501';
  end if;
  select acc.logo_path, acc.xmin::text || ':' || cfg.xmin::text into previous_logo, current_revision
  from public.accounts acc join public.account_settings cfg on cfg.account_id = acc.id
  where acc.id = target_id for update of acc, cfg;
  if not found or revision is distinct from current_revision then
    raise exception 'The account has changed' using errcode = '40001';
  end if;

  a := jsonb_populate_record(null::public.accounts, details);
  s := jsonb_populate_record(null::public.account_settings, settings);
  if a.is_company is null or a.is_person is null or a.is_company = a.is_person
    or (a.is_company and nullif(btrim(a.company_name), '') is null)
    or (a.is_person and (nullif(btrim(a.first_name), '') is null or nullif(btrim(a.last_name), '') is null))
    or nullif(btrim(a.contact_first_name), '') is null or nullif(btrim(a.contact_last_name), '') is null
    or coalesce(a.contact_email, '') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or coalesce(a.phone_international_number, '') !~ '^[+][1-9][0-9]{4,14}$'
  then
    raise exception 'Invalid account information' using errcode = '22023';
  end if;
  if not (details ? 'logo_path') then
    a.logo_path := previous_logo;
  end if;
  if a.logo_path is distinct from previous_logo and a.logo_path is not null and not exists (
    select 1 from storage.objects o where o.bucket_id = 'account-logos'
      and o.name = a.logo_path and o.owner_id = auth.uid()::text
  ) then
    raise exception 'Account logo is unavailable' using errcode = '22023';
  end if;

  update public.accounts set
    account_name = case when a.is_company then btrim(a.company_name)
      else btrim(a.first_name) || ' ' || btrim(a.last_name) end,
    company_name = a.company_name, first_name = a.first_name, last_name = a.last_name,
    is_company = a.is_company, is_person = a.is_person,
    contact_first_name = a.contact_first_name, contact_last_name = a.contact_last_name, contact_email = a.contact_email,
    phone_country_code = a.phone_country_code, phone_international_number = a.phone_international_number,
    phone_national_number = a.phone_national_number,
    address_line_1 = a.address_line_1, address_line_2 = a.address_line_2,
    city = a.city, state = a.state, postal_code = a.postal_code, country = a.country,
    billing_same_as_address = a.billing_same_as_address,
    billing_address_line_1 = case when a.billing_same_as_address then a.address_line_1 else a.billing_address_line_1 end,
    billing_address_line_2 = case when a.billing_same_as_address then a.address_line_2 else a.billing_address_line_2 end,
    billing_city = case when a.billing_same_as_address then a.city else a.billing_city end,
    billing_state = case when a.billing_same_as_address then a.state else a.billing_state end,
    billing_country = case when a.billing_same_as_address then a.country else a.billing_country end,
    billing_postal_code = case when a.billing_same_as_address then a.postal_code else a.billing_postal_code end,
    brand_color = a.brand_color, logo_path = a.logo_path
  where id = target_id;

  update public.account_settings set
    logbook_logo_source = s.logbook_logo_source, currency = s.currency,
    dispatch_service = s.dispatch_service, dispatch_plan = s.dispatch_plan,
    aircraft_management_company = s.aircraft_management_company, charter = s.charter,
    invoices = s.invoices, current_invoice_number = s.current_invoice_number, invoice_remark = s.invoice_remark,
    passengers_logbook = s.passengers_logbook, separate_day_night = s.separate_day_night,
    landing_window_days = s.landing_window_days, total_landings = s.total_landings,
    takeoff_day = s.takeoff_day, takeoff_night = s.takeoff_night, landing_day = s.landing_day, landing_night = s.landing_night,
    sic_landing_currency = s.sic_landing_currency, can_act_as_pilot_flying = s.can_act_as_pilot_flying
  where account_id = target_id;
  return jsonb_build_object('id', target_id, 'logo_path', a.logo_path, 'previous_logo', previous_logo);
end;
$$;

-- Foreign keys protect linked aircraft, users and owners. Only settings cascade.
create function private.delete_managed_account(target_id uuid, expected_name text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  previous_logo text;
begin
  if not private.is_account_superadmin() then
    raise exception 'Account management requires a JetOrg superadmin' using errcode = '42501';
  end if;
  delete from public.accounts where id = target_id and account_name = expected_name
    returning logo_path into previous_logo;
  if not found then
    raise exception 'The account has changed' using errcode = '40001';
  end if;
  return jsonb_build_object('id', target_id, 'previous_logo', previous_logo);
end;
$$;

create function public.get_managed_account(target_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.get_managed_account(target_id); $$;

create function public.update_managed_account(target_id uuid, revision text, details jsonb, settings jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.update_managed_account(target_id, revision, details, settings); $$;

create function public.delete_managed_account(target_id uuid, expected_name text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.delete_managed_account(target_id, expected_name); $$;

revoke all on function private.get_managed_account(uuid), private.update_managed_account(uuid,text,jsonb,jsonb),
  private.delete_managed_account(uuid,text), public.get_managed_account(uuid),
  public.update_managed_account(uuid,text,jsonb,jsonb), public.delete_managed_account(uuid,text) from public, anon;
grant execute on function private.get_managed_account(uuid), private.update_managed_account(uuid,text,jsonb,jsonb),
  private.delete_managed_account(uuid,text), public.get_managed_account(uuid),
  public.update_managed_account(uuid,text,jsonb,jsonb), public.delete_managed_account(uuid,text) to authenticated;

alter policy account_logos_provision_select on storage.objects to authenticated
using (bucket_id = 'account-logos' and (select private.is_account_superadmin()));
alter policy account_logos_provision_delete on storage.objects to authenticated
using (bucket_id = 'account-logos' and private.is_unassigned_account_logo(name));
