-- Synthetic technician for testing inspector authorization in Users and Settings.
-- This fixture does not grant inspection rights or change the account policy.
do $$
declare
  member uuid:='00000000-0000-4000-8000-000000000006';
  tenant uuid:=(select account_id from public.users where id='00000000-0000-4000-8000-000000000001');
begin
  if tenant is null or to_regclass('auth.local_migrations') is null then return; end if;
  insert into auth.users(id,email,email_confirmed_at) values(member,'inspector@example.invalid',now());
  insert into public.users(id,user_type,account_id,first_name,last_name,full_name,phone_international_number)
    values(member,'account',tenant,'Jordan','Reed','Jordan Reed','+12025550148');
  insert into public.user_roles(user_id,role_code) values(member,'technician');
  insert into private.technician_aircraft(user_id,aircraft_id)
    select member,id from public.aircraft where account_id=tenant and registration='TEST-LB-01';
  insert into private.crew_records(member,kind,issued,details)
    values(member,'license',date '2020-01-01',
      '{"licenseType":"A&P","number":"TEST-ONLY-INSPECTION","authority":"Fictional QA"}');
end;
$$;
