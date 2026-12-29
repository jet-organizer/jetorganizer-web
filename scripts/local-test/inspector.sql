-- Synthetic Technicians only. Neither profile gets inspection rights by default.
do $$
declare
  person record;
  tenant uuid:=(select account_id from public.users where id='00000000-0000-4000-8000-000000000001');
begin
  if tenant is null or to_regclass('auth.local_migrations') is null then return; end if;
  for person in select * from (values
    ('00000000-0000-4000-8000-000000000006'::uuid,'Jordan','Reed','inspector','+12025550148','TEST-ONLY-INSPECTION'),
    ('00000000-0000-4000-8000-000000000007'::uuid,'Taylor','Brooks','backup','+12025550149','TEST-ONLY-BACKUP')
  ) as fixtures(id,first_name,last_name,mailbox,phone,license_number)
  loop
    if exists(select from auth.users where id=person.id) then continue; end if;
    insert into auth.users(id,email,email_confirmed_at) values(person.id,person.mailbox||'@example.invalid',now());
    insert into public.users(id,user_type,account_id,first_name,last_name,full_name,phone_international_number)
      values(person.id,'account',tenant,person.first_name,person.last_name,person.first_name||' '||person.last_name,person.phone);
    insert into public.user_roles(user_id,role_code) values(person.id,'technician');
    insert into private.technician_aircraft(user_id,aircraft_id)
      select person.id,id from public.aircraft where account_id=tenant and registration='TEST-LB-01';
    insert into private.crew_records(member,kind,issued,details)
      values(person.id,'license',date '2020-01-01',
        jsonb_build_object('licenseType','A&P','number',person.license_number,'authority','Fictional QA'));
  end loop;
end;
$$;
