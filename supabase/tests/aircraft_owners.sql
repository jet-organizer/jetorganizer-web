-- Run on an isolated database with the project migrations applied.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  reader uuid := gen_random_uuid();
  jetorg uuid := gen_random_uuid();
  owner_user uuid := gen_random_uuid();
  target uuid := gen_random_uuid();
  other_owner uuid := gen_random_uuid();
  rev uuid;
  current_rev uuid;
  details jsonb := '{"is_company":true,"is_person":false,"company_name":"QA Owner","contact_email":"qa@example.com",
    "contact_first_name":"Test","contact_last_name":"Vega","phone_international_number":"+12025550147",
    "billing_same_as_address":true,"city":"Miami","billing_city":"Stale","brand_color":"#123456"}';
begin
  -- Creating an aircraft requires a confirmed Account session.
  insert into auth.users(id,email_confirmed_at) values (manager,now()), (reader,null), (jetorg,null), (owner_user,null);
  insert into public.accounts(id,account_name) values (tenant,'QA A'), (other,'QA B');
  insert into public.users(id,user_type,account_id) values
    (manager,'account',tenant), (reader,'account',tenant), (jetorg,'jetorg',null);
  insert into public.user_roles(user_id,role_code) values (manager,'admin'), (reader,'pilot'), (jetorg,'superadmin');
  perform set_config('request.jwt.claim.sub',jetorg::text,true);
  set local role authenticated;
  perform public.save_aircraft_owner(other_owner,other,null,details);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  if (select count(*) from public.aircraft_owner_accounts()) <> 1 or exists(select from public.aircraft_owners where id=other_owner)
    then raise exception 'Cross-account read'; end if;
  begin
    perform public.save_aircraft_owner(target,other,null,details);
    raise exception 'Cross-account create';
  exception when insufficient_privilege then null; end;
  if private.can_manage_owner_logo(other::text || '/' || other_owner::text || '/' || gen_random_uuid()::text || '.png')
    or not private.can_manage_owner_logo(tenant::text || '/' || target::text || '/' || gen_random_uuid()::text || '.png')
    then raise exception 'Invalid logo scope'; end if;
  begin
    perform public.save_aircraft_owner(target,tenant,null,details || '{"logo_path":"unowned.png"}');
    raise exception 'Unowned logo accepted';
  exception when invalid_parameter_value then null; end;
  perform public.save_aircraft_owner(target,tenant,null,details);
  select revision into strict rev from public.aircraft_owners where id=target and billing_city='Miami' and brand_color='#123456';
  begin
    perform public.save_aircraft_owner(target,tenant,rev,details || '{"contact_email":"changed@example.com"}');
    raise exception 'Contact email edited';
  exception when invalid_parameter_value then null; end;
  perform public.save_aircraft_owner(target,tenant,rev,details ||
    '{"is_company":false,"is_person":true,"first_name":"Sam","last_name":"Vega","city":"Dallas"}');
  select revision into strict current_rev from public.aircraft_owners
    where id=target and aircraft_owner_name='Sam Vega' and billing_city='Dallas' and revision<>rev;
  begin
    perform public.delete_aircraft_owner(target,tenant,rev);
    raise exception 'Stale delete';
  exception when serialization_failure then null; end;
  begin
    perform public.save_aircraft_owner(target,tenant,rev,details);
    raise exception 'Stale update';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',reader::text,true);
  if (select count(*) from public.aircraft_owners) <> 1 then raise exception 'Reader scope'; end if;
  begin
    perform public.save_aircraft_owner(target,tenant,current_rev,details);
    raise exception 'Reader edited';
  exception when insufficient_privilege then null; end;
  begin
    perform public.delete_aircraft_owner(target,tenant,current_rev);
    raise exception 'Reader deleted';
  exception when insufficient_privilege then null; end;
  reset role;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values(owner_user,'aircraft_owner',tenant,target);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',owner_user::text,true);
  if exists(select from public.aircraft_owners) then raise exception 'Owner login can read directory'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.delete_aircraft_owner(target,tenant,current_rev);
    raise exception 'Deleted linked owner';
  exception when foreign_key_violation then null; end;
  reset role;
  delete from public.users where id=owner_user;
  insert into public.aircraft(created_by,aircraft_type,registration,owner_name,account_id,aircraft_owner_id,fuel_unit,
    maintenance_email,maintenance_contract,uses_aircraft_logbook)
  values(manager::text,'AT45','N000QA','Sam Vega',tenant,target,
    'LB','qa@example.com','QA',false);
  begin
    update public.aircraft set aircraft_owner_id=other_owner where aircraft_owner_id=target;
    raise exception 'Aircraft linked to an owner in another account';
  exception when foreign_key_violation then null; end;
  set local role authenticated;
  begin
    perform public.delete_aircraft_owner(target,tenant,current_rev);
    raise exception 'Deleted an owner with linked aircraft';
  exception when foreign_key_violation then null; end;
  reset role;
  delete from public.aircraft where aircraft_owner_id=target;
  insert into public.account_settings(account_id,logbook_logo_source,dispatch_service,aircraft_management_company,
    charter,invoices,passengers_logbook,separate_day_night,landing_window_days,sic_landing_currency,can_act_as_pilot_flying)
    values(tenant,'account','platform',false,false,false,false,false,90,false,false);
  set local role authenticated;
  if public.aircraft_owner_access()->>'menu' is distinct from 'users' or exists(select from public.aircraft_owners)
    then raise exception 'Aircraft Users switch failed'; end if;
  reset role;
  update public.account_settings set aircraft_management_company=true where account_id=tenant;
  update public.user_roles set role_code='superadmin' where user_id=manager;
  set local role authenticated;
  if public.aircraft_owner_access()->>'menu' is distinct from 'owners' then raise exception 'Owners switch failed'; end if;
  perform public.delete_aircraft_owner(target,tenant,current_rev);
  if exists(select from public.aircraft_owners) then raise exception 'Incomplete delete'; end if;
  perform set_config('request.jwt.claim.sub',jetorg::text,true);
  if not exists(select from public.aircraft_owners where id=other_owner) then raise exception 'Other owner missing'; end if;
end;
$$;
rollback;
