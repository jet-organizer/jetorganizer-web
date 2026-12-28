-- Only for the socket-only local cluster. Never provision these permissions on a hosted account.
do $$
declare
  technician uuid:='00000000-0000-4000-8000-000000000005';
  tenant uuid:=(select account_id from public.users where id='00000000-0000-4000-8000-000000000001');
begin
  if tenant is null or to_regclass('auth.local_migrations') is null then return; end if;
  insert into auth.users(id,email,email_confirmed_at) values(technician,'technician@example.invalid',now());
  insert into public.users(id,user_type,account_id,full_name) values(technician,'account',tenant,'Casey Lane');
  insert into public.user_roles(user_id,role_code) values(technician,'technician');
  insert into private.technician_aircraft(user_id,aircraft_id)
    select technician,id from public.aircraft where account_id=tenant and registration='TEST-LB-01';
  insert into private.crew_records(member,kind,issued,details)
    values(technician,'license',date '2020-01-01',
      '{"licenseType":"A&P","number":"TEST-ONLY-SIGNOFF","authority":"Fictional QA"}');
  insert into private.maintenance_signoff_policy(account_id,operation,license_type)
    values(tenant,'watch','A&P'),(tenant,'corrective','A&P'),(tenant,'resolve_watch','A&P')
    on conflict do nothing;
end;
$$;
