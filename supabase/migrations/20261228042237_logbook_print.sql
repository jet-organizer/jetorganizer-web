-- Preserve the trip as closed. Do not expose the manifest in the list or version history.
alter table private.aircraft_logbooks add column print_context jsonb;

create function private.capture_trip_sheet() returns trigger
language plpgsql set search_path='' as $$
declare
  a public.aircraft;
  plan jsonb;
  leg jsonb;
  crew jsonb;
  posted record;
begin
  if new.number is null or new.status<>'Filled' or (tg_op='UPDATE' and old.status<>'Incomplete') then
    return new;
  end if;
  -- post_logbook has already advanced the counters within the same locked transaction.
  select * into strict a from public.aircraft where id=new.aircraft_id and account_id=new.account_id
    and aircraft_owner_id=new.owner_id;
  select * into posted from private.logbook_effect(new.details);
  select details into strict plan from private.schedule_events where id=new.event_id
    and aircraft_id=a.id and account_id=new.account_id and owner_id=new.owner_id;
  select item into strict leg from jsonb_array_elements(plan->'legs') with ordinality as legs(item,n)
    where item#>>'{from,id}'=split_part(new.route_key,':',1) and item#>>'{to,id}'=split_part(new.route_key,':',2)
    order by n offset (split_part(new.route_key,':',3)::integer-1) limit 1;
  select jsonb_agg(jsonb_build_object('name',coalesce(nullif(u.full_name,''),concat_ws(' ',u.first_name,u.last_name)),
    'role',case when u.id::text=plan->>'pic' then 'pic' when u.id::text=plan->>'sic' then 'sic'
      when exists(select from public.user_roles r where r.user_id=u.id and role_code='flight_attendant')
        then 'attendant' else 'extra' end) order by list.n) into crew
    from unnest(new.crew) with ordinality as list(id,n)
    join public.users u on u.id=list.id and u.account_id=new.account_id;
  new.print_context:=jsonb_build_object(
    'serial',a.serial_number,'owner',a.owner_name,'crew',coalesce(crew,'[]'),
    'passengers',array(select concat_ws(' ',nullif(p->>'first',''),nullif(p->>'middle',''),nullif(p->>'last',''))
      from jsonb_array_elements(leg->'passengers') p),
    'airframe',a.airframe_total_seconds-posted.seconds,'landings',a.airframe_landings-posted.landings,
    'engineTimes',array[a.engine_1_total_seconds-posted.seconds,a.engine_2_total_seconds-posted.seconds,
      a.engine_3_total_seconds-posted.seconds],
    'engineCycles',array[a.engine_1_cycles-posted.cycles,a.engine_2_cycles-posted.cycles,a.engine_3_cycles-posted.cycles],
    'apuTime',a.apu_total_seconds-posted.apu_seconds,'apuCycles',a.apu_cycles-posted.apu_cycles);
  return new;
end;
$$;
revoke all on function private.capture_trip_sheet() from public,anon,authenticated,service_role;
create trigger capture_trip_sheet before insert or update of status on private.aircraft_logbooks
  for each row execute function private.capture_trip_sheet();

-- Only an authorized, current, numbered version can be printed. Never include a pending proposal.
create function private.logbook_document(book_revision uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'number',b.number,'registration',b.registration,'aircraft_type',b.aircraft_type,
    'origin',b.origin,'destination',b.destination,'status',b.status,'version',b.version,
    'unit',b.fuel_unit,'engines',t.engine_count,'apu',t.apu<>'N',
    'details',b.details-'{receipts,member}'::text[],'context',b.print_context,
    'pilot',(select h.snapshot->>'pilot' from private.logbook_history h where h.logbook=b.id
      and h.snapshot->>'action' in ('close','approve') order by h.seq desc limit 1),
    'owner',coalesce(b.print_context->>'owner',o.aircraft_owner_name),
    'brand',case when s.logbook_logo_source='aircraft_owner' then coalesce(b.print_context->>'owner',o.aircraft_owner_name)
      else c.account_name end,
    'logo',case when s.logbook_logo_source='aircraft_owner' then o.logo_path else c.logo_path end,
    'ownerLogo',coalesce(s.logbook_logo_source='aircraft_owner',false))
  from private.visible_logbooks(private.schedule_actor()) e
  join private.aircraft_logbooks b on b.id=e.id and b.revision=book_revision
  join public.aircraft_types t on t.aircraft_type=b.aircraft_type
  join public.accounts c on c.id=b.account_id
  left join public.account_settings s on s.account_id=b.account_id
  left join public.aircraft_owners o on o.id=b.owner_id and o.account_id=b.account_id
  where auth.uid() is not null and b.number is not null and b.status in ('Filled','Amended','Voided')
$$;
create function public.logbook_document(book_revision uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.logbook_document(book_revision)
$$;
revoke all on function private.logbook_document(uuid),public.logbook_document(uuid) from public,anon,authenticated,service_role;
grant execute on function private.logbook_document(uuid),public.logbook_document(uuid) to authenticated;
