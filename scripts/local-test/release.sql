-- Synthetic release permission for one training assignment. Revocation survives restarts.
insert into private.maintenance_release_authority(user_id,aircraft_id)
select t.user_id,t.aircraft_id from private.technician_aircraft t
  join public.aircraft a on a.id=t.aircraft_id
where to_regclass('auth.local_migrations') is not null
  and t.user_id='00000000-0000-4000-8000-000000000005' and a.registration='TEST-LB-01'
on conflict do nothing;
