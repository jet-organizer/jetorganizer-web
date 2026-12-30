-- Only a privileged import can supply a source ID. Native writes still require
-- a credited pilot and explicit counts. An unknown historical split stays null.
alter table private.aircraft_logbooks
  add column bubble_logbook_id text,
  add unique (account_id, bubble_logbook_id),
  alter column takeoff_day drop not null,
  alter column takeoff_night drop not null,
  alter column landing_day drop not null,
  alter column landing_night drop not null,
  drop constraint closed_activity,
  add constraint closed_activity check (
    case when bubble_logbook_id is null then
      takeoff_day is not null and takeoff_night is not null
      and landing_day is not null and landing_night is not null
      and (status='Incomplete' or (member is not null and flown is not null
        and greatest(landing_day,landing_night)>0))
    else
      bubble_logbook_id ~ '^[0-9]+x[0-9]+$' and status='Filled' and member is null
      and flown is not null and number is not null and btrim(number)<>''
      and request is null and version=1 and not (details ? 'member')
      and coalesce((details->>'landing_total')::int,0)>0
      and ((landing_day is null and landing_night is null) or
        (landing_day is not null and landing_night is not null
         and landing_day+landing_night=(details->>'landing_total')::int))
    end
  );

-- Imported opening balances come from the original log, never the live plane.
drop trigger capture_trip_sheet on private.aircraft_logbooks;
create trigger capture_trip_sheet before insert or update of status on private.aircraft_logbooks
  for each row when (new.bubble_logbook_id is null) execute function private.capture_trip_sheet();

create function private.protect_imported_flight() returns trigger
language plpgsql set search_path='' as $$
begin
  raise insufficient_privilege using message='Imported flight history is read-only.';
end;
$$;
revoke all on function private.protect_imported_flight() from public,anon,authenticated,service_role;
create trigger protect_imported_flight before update or delete on private.aircraft_logbooks
  for each row when (old.bubble_logbook_id is not null) execute function private.protect_imported_flight();

-- No credit or landing currency can come from an unattributed flight.
create or replace view private.completed_activity with (security_invoker=true) as
  select id,revision,account_id,member,aircraft_type,flown,source,takeoff_day,takeoff_night,landing_day,landing_night,
    null::text as registration from private.pilot_activity
  union all
  select id,revision,account_id,member,aircraft_type,flown,'logbook',takeoff_day,takeoff_night,landing_day,landing_night,
    registration from private.aircraft_logbooks where member is not null and status in ('Filled','Amended');

create or replace function private.aircraft_logbooks_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  actor jsonb := private.schedule_actor();
begin
  if actor is null then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg((to_jsonb(e)-'{account_id,owner_id,crew,aircraft_id,id,token,member}'::text[])
    || case when b.bubble_logbook_id is not null then jsonb_build_object('manage',false,'write',false,'pilots','[]'::jsonb)
       else private.logbook_rights(actor,a.id,e.crew,case when e.status<>'Incomplete' then e.member end) end
    || jsonb_build_object('revision',e.token,'unit',coalesce(e.fuel_unit,a.fuel_unit),'apu',t.apu<>'N','engines',t.engine_count,
      'fuel_balance',coalesce(b.fuel_opening,a.fuel_on_board,0),'fuel_limit',coalesce(a.fuel_correction_high,0),
      'history',coalesce((select jsonb_agg(h.snapshot order by h.seq desc)
        from private.logbook_history h where h.logbook=e.id),'[]'::jsonb))
    order by e.scheduled desc,e.event_id,e.route_key),'[]'::jsonb)
  from private.visible_logbooks(actor) e left join private.aircraft_logbooks b on b.id=e.id
  join public.aircraft_types t on t.aircraft_type=e.aircraft_type
  left join public.aircraft a on a.id=e.aircraft_id and a.account_id=e.account_id and a.aircraft_owner_id=e.owner_id
  );
end;
$$;
