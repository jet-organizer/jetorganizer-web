-- Run through import.mjs in one transaction. The batch never enters a public RPC.
\getenv batch JET_FLIGHTS
set local jet.flight_batch = :'batch';
do $$
declare
  batch jsonb := current_setting('jet.flight_batch')::jsonb;
  plane public.aircraft;
  entry jsonb;
  data jsonb;
  context jsonb;
  actor uuid;
  book private.aircraft_logbooks;
  inserted integer := 0;
begin
  if current_database()<>'jet88_aircraft' or inet_server_addr() is not null
     or to_regclass('auth.local_migrations') is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(18261227);
  select a.* into strict plane from public.aircraft a
  join public.aircraft_owners o on o.id=a.aircraft_owner_id and o.account_id=a.account_id
  where a.id=(batch->>'plane')::uuid and a.account_id=(batch->>'account')::uuid
    and o.id=(batch->>'owner')::uuid and a.registration='TEST-LB-28Q'
    and a.aircraft_type='AT45' and a.fuel_unit='LB' and a.uses_aircraft_logbook
    and a.aircraft_logbook_prefix='FLT' and a.maintenance_logbook_prefix='MNT'
  for update of a;
  select u.id into strict actor from public.users u join public.user_roles r on r.user_id=u.id
    where u.account_id=plane.account_id and u.user_type='account' and u.status='active' and r.role_code='superadmin';

  if batch->'closing' is distinct from jsonb_build_object(
       'airframe',plane.airframe_total_seconds,'landings',plane.airframe_landings,
       'engineTimes',array[plane.engine_1_total_seconds,plane.engine_2_total_seconds],
       'engineCycles',array[plane.engine_1_cycles,plane.engine_2_cycles],
       'apuTime',plane.apu_total_seconds,'apuCycles',plane.apu_cycles,'fuel',plane.fuel_on_board)
     or (batch->>'nextFlight')::int is distinct from plane.aircraft_logbook_starting_number
     or (batch->>'nextMaintenance')::int is distinct from plane.maintenance_logbook_starting_number
     then raise exception 'Aircraft balances or sequences do not match the reviewed history'; end if;

  for entry in select value from jsonb_array_elements(batch->'entries') loop
    data:=entry->'details';
    context:=((entry->'opening')-'fuel') || jsonb_build_object('owner',plane.owner_name,'serial',plane.serial_number,
      'crew','[]'::jsonb,'passengers','[]'::jsonb);
    select * into book from private.aircraft_logbooks
      where account_id=plane.account_id and bubble_logbook_id=entry->>'id';
    if found then
      if book.aircraft_id<>plane.id or book.owner_id<>plane.aircraft_owner_id
         or book.number<>entry->>'number' or book.origin<>entry->>'origin' or book.destination<>entry->>'destination'
         or book.details is distinct from data or book.print_context is distinct from context
         then raise exception 'Conflicting historical flight. Review the source before retrying.'; end if;
      continue;
    end if;
    -- Preserve the source opening readings. Never invoke the operational close or posting functions.
    insert into private.aircraft_logbooks as b(
      bubble_logbook_id,account_id,owner_id,aircraft_id,registration,aircraft_type,event_id,route_key,
      origin,destination,scheduled,timing,crew,member,flown,landing_day,landing_night,details,
      updated_by,number,status,version,fuel_unit,fuel_opening,print_context)
    values(entry->>'id',plane.account_id,plane.aircraft_owner_id,plane.id,plane.registration,plane.aircraft_type,
      gen_random_uuid(),'history',entry->>'origin',entry->>'destination',(data->>'flown')::date,
      (data->>'out')||' UTC · OUT','{}',null,(data->>'flown')::date,(data->>'landing_day')::int,
      (data->>'landing_night')::int,data,actor,entry->>'number','Filled',1,plane.fuel_unit,
      (data->>'fuel_before')::numeric,context) returning b.* into book;
    insert into private.logbook_history(logbook,snapshot) values
      (book.id,private.logbook_snapshot(book,'import','Bubble history. No recorded pilot or new activity credit.'));
    inserted:=inserted+1;
  end loop;
  if (select a from public.aircraft a where a.id=plane.id) is distinct from plane
    then raise exception 'Import changed aircraft data'; end if;
  raise notice 'Verified % flights, inserted %',jsonb_array_length(batch->'entries'),inserted;
end;
$$;
