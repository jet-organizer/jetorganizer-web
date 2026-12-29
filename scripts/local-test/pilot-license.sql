-- Synthetic pilot credential for FC Deferral in the isolated test cluster only.
insert into private.crew_records(member,kind,issued,details)
  select id,'license',date '2020-01-01','{"licenseType":"ATP","number":"TEST-ONLY-FC","authority":"Fictional QA"}'
  from public.users where id='00000000-0000-4000-8000-000000000002'
    and to_regclass('auth.local_migrations') is not null;
