-- Run in a transaction against a database with an active JetOrg superadmin.
begin;
do $$
declare
  actor uuid;
  target uuid := gen_random_uuid();
  details jsonb := '{"is_company":true,"is_person":false,"company_name":"QA JET17 Rollback",
    "contact_first_name":"Test","contact_last_name":"Orion","contact_email":"qa@example.com",
    "phone_international_number":"+12025550147","billing_same_as_address":true,"city":"Miami"}';
  settings jsonb := '{"logbook_logo_source":"account","dispatch_service":"platform","dispatch_plan":"pay_per_use",
    "aircraft_management_company":false,"charter":false,"invoices":false,"passengers_logbook":false,
    "separate_day_night":false,"landing_window_days":90,"total_landings":3,
    "sic_landing_currency":false,"can_act_as_pilot_flying":false}';
  loaded jsonb;
begin
  select u.id into strict actor from public.users u join public.user_roles r on r.user_id = u.id
    where u.user_type = 'jetorg' and u.status = 'active' and r.role_code = 'superadmin' limit 1;
  perform set_config('request.jwt.claim.sub', actor::text, true);
  set local role authenticated;
  perform public.create_managed_account(target, details, settings);
  loaded := public.get_managed_account(target);
  if loaded #>> '{account,billing_city}' is distinct from 'Miami' then raise exception 'Billing mismatch'; end if;
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  if public.get_managed_account(target) is not null or exists (select from public.list_managed_accounts() where id = target)
    then raise exception 'Unauthorized read'; end if;
  begin
    perform public.update_managed_account(target, loaded->>'revision', details, settings);
    raise exception 'Unauthorized edit';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_managed_account(target, 'QA JET17 Rollback');
    raise exception 'Unauthorized deletion';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', actor::text, true);
  begin
    perform public.update_managed_account(target, 'stale', details, settings);
    raise exception 'Stale edit';
  exception when serialization_failure then null;
  end;
  perform public.update_managed_account(target, loaded->>'revision',
    details || '{"company_name":"QA JET17 Updated","city":"Dallas"}', settings || '{"total_landings":0}');
  loaded := public.get_managed_account(target);
  if loaded #>> '{account,billing_city}' is distinct from 'Dallas'
    or loaded #>> '{settings,total_landings}' is distinct from '0'
    or not exists (select from public.list_managed_accounts() where id = target and account_name = 'QA JET17 Updated')
    then raise exception 'Edit mismatch'; end if;
  begin
    perform public.delete_managed_account(target, 'QA JET17 Rollback');
    raise exception 'Stale delete';
  exception when serialization_failure then null;
  end;
  reset role;
  insert into public.aircraft_owners(account_id, aircraft_owner_name) values (target, 'QA Owner');
  set local role authenticated;
  begin
    perform public.delete_managed_account(target, 'QA JET17 Updated');
    raise exception 'Linked account deleted';
  exception when foreign_key_violation then null;
  end;
  reset role;
  delete from public.aircraft_owners where account_id = target;
  set local role authenticated;
  perform public.delete_managed_account(target, 'QA JET17 Updated');
  reset role;
  if exists (select from public.accounts where id = target) or exists (select from public.account_settings where account_id = target)
    then raise exception 'Incomplete deletion'; end if;
end;
$$;
rollback;
