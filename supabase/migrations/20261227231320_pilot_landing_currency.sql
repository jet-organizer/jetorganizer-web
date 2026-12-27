-- Daily totals are completed activity. Planned trips never add to these counts.
create table private.pilot_activity (
  id uuid primary key default gen_random_uuid(),
  revision uuid not null default gen_random_uuid(),
  member uuid not null references public.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  aircraft_type text not null references public.aircraft_types(aircraft_type),
  flown date not null check (isfinite(flown) and flown >= date '0001-01-01'),
  source text not null check (source in ('internal','external')),
  takeoff_day integer not null check (takeoff_day >= 0),
  takeoff_night integer not null check (takeoff_night >= 0),
  landing_day integer not null check (landing_day >= 0),
  landing_night integer not null check (landing_night >= 0),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  check (greatest(takeoff_day,takeoff_night,landing_day,landing_night)>0),
  unique (member,aircraft_type,flown,source)
);
create index pilot_activity_account on private.pilot_activity(account_id);
create index pilot_activity_type on private.pilot_activity(aircraft_type);
alter table private.pilot_activity enable row level security;
revoke all on private.pilot_activity from public,anon,authenticated,service_role;

create function private.manage_pilot_activity(target uuid, operation text, record_id uuid,
  expected_revision uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor jsonb;
  tenant uuid;
  d private.pilot_activity;
begin
  if operation <> 'list' then perform pg_advisory_xact_lock(18261227); end if;
  actor := private.directory_access();
  select u.account_id into tenant from public.users u
    where u.id=target and private.in_directory(actor,u.account_id,u.aircraft_owner_id)
      and exists(select from public.user_roles where user_id=u.id and role_code='pilot')
      and (actor->>'level'='superadmin' or (actor->>'level'='admin'
        and not exists(select from public.user_roles where user_id=u.id and role_code='superadmin')));
  if tenant is null then raise insufficient_privilege; end if;

  if operation in ('create','edit') then
    if jsonb_typeof(payload) is distinct from 'object' or not coalesce(
        payload->>'flown' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and (payload->>'flown')::date <= (now() at time zone 'UTC')::date
        and payload->>'source' in ('internal','external')
        and not exists(select from unnest(array['takeoff_day','takeoff_night','landing_day','landing_night']) k
          where jsonb_typeof(payload->k) is distinct from 'number' or payload->>k !~ '^[0-9]+$'),false)
      then raise check_violation; end if;
    select * into d from jsonb_populate_record(null::private.pilot_activity,payload);
    if operation='create' then
      insert into private.pilot_activity(member,account_id,aircraft_type,flown,source,
        takeoff_day,takeoff_night,landing_day,landing_night,updated_by)
        values(target,tenant,d.aircraft_type,d.flown,d.source,d.takeoff_day,d.takeoff_night,d.landing_day,d.landing_night,auth.uid());
    else
      update private.pilot_activity set aircraft_type=d.aircraft_type,flown=d.flown,source=d.source,
        takeoff_day=d.takeoff_day,takeoff_night=d.takeoff_night,landing_day=d.landing_day,landing_night=d.landing_night,
        revision=gen_random_uuid(),updated_by=auth.uid(),updated_at=now()
        where id=record_id and member=target and account_id=tenant and revision=expected_revision;
      if not found then raise serialization_failure; end if;
    end if;
  elsif operation='delete' then
    delete from private.pilot_activity where id=record_id and member=target and account_id=tenant and revision=expected_revision;
    if not found then raise serialization_failure; end if;
  elsif operation is distinct from 'list' then raise invalid_parameter_value;
  end if;
  return coalesce((select jsonb_agg(to_jsonb(a)-'{account_id,member,updated_by,updated_at}'::text[]
      order by a.flown desc,a.aircraft_type,a.source)
    from private.pilot_activity a where a.member=target and a.account_id=tenant),'[]');
end;
$$;

create function public.manage_pilot_activity(target uuid, operation text, record_id uuid default null,
  expected_revision uuid default null, payload jsonb default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.manage_pilot_activity(target,operation,record_id,expected_revision,payload);
$$;

-- Scheduling sees totals only, never the pilot's activity rows or other account settings.
create function private.landing_currency(plane_id uuid,pilots uuid[],days date[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor jsonb := private.schedule_actor();
  plane public.aircraft;
  settings public.account_settings;
  minimums jsonb;
  checks jsonb;
begin
  select * into plane from public.aircraft a where a.id=plane_id and a.account_id=(actor->>'account')::uuid
    and (actor->>'type'='account' or a.aircraft_owner_id=(actor->>'owner')::uuid);
  if not found then raise insufficient_privilege; end if;
  if not coalesce(cardinality(days) between 1 and 10 and cardinality(pilots) between 1 and 2,false)
    or exists(select from unnest(days) d where d is null or d not between date '0001-01-01' and date '9999-12-31')
    then raise invalid_parameter_value; end if;
  if (select count(*) from private.schedule_crew(actor) c where c.id=any(pilots)
    and plane.id=any(c.aircraft))<>cardinality(pilots) then raise insufficient_privilege; end if;

  select * into settings from public.account_settings where account_id=plane.account_id;
  if not found then return jsonb_build_object('type',plane.aircraft_type,'configured',false); end if;
  minimums := case when settings.separate_day_night then jsonb_build_object(
    'takeoff_day',settings.takeoff_day,'takeoff_night',settings.takeoff_night,
    'landing_day',settings.landing_day,'landing_night',settings.landing_night)
    else jsonb_build_object('total',settings.total_landings) end;
  select jsonb_agg(jsonb_build_object('pilot',p,'day',day,
    'history',exists(select from private.pilot_activity h where h.member=p and h.account_id=plane.account_id
      and h.aircraft_type=plane.aircraft_type and h.flown<day),
    'counts',jsonb_build_object('takeoff_day',totals.td,'takeoff_night',totals.tn,'landing_day',totals.ld,
      'landing_night',totals.ln,'total',totals.ld+totals.ln))) into checks
    from unnest(pilots) p cross join (select distinct unnest(days) as day) dates
    cross join lateral (select coalesce(sum(a.takeoff_day),0) td,coalesce(sum(a.takeoff_night),0) tn,
      coalesce(sum(a.landing_day),0) ld,coalesce(sum(a.landing_night),0) ln
      from private.pilot_activity a where a.member=p and a.account_id=plane.account_id
        and a.aircraft_type=plane.aircraft_type and a.flown<day
        and a.flown>=day-least(settings.landing_window_days,day-date '0001-01-01')) totals;
  return jsonb_build_object('type',plane.aircraft_type,'configured',true,'window',settings.landing_window_days,
    'requireSic',settings.sic_landing_currency,'minimums',minimums,'checks',checks);
end;
$$;

create function public.landing_currency(plane_id uuid,pilots uuid[],days date[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.landing_currency(plane_id,pilots,days);
$$;
revoke all on function private.manage_pilot_activity(uuid,text,uuid,uuid,jsonb),
  public.manage_pilot_activity(uuid,text,uuid,uuid,jsonb),private.landing_currency(uuid,uuid[],date[]),
  public.landing_currency(uuid,uuid[],date[]) from public,anon,authenticated,service_role;
grant execute on function private.manage_pilot_activity(uuid,text,uuid,uuid,jsonb),
  public.manage_pilot_activity(uuid,text,uuid,uuid,jsonb),private.landing_currency(uuid,uuid[],date[]),
  public.landing_currency(uuid,uuid[],date[]) to authenticated;

create or replace function private.change_schedule(plane_id uuid, event_id uuid, expected_revision uuid,
  payload jsonb, allow_overlap boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
<<mutation>>
declare
  actor jsonb := private.schedule_actor();
  plane public.aircraft;
  previous private.schedule_events;
  kind text := payload->>'kind';
  details jsonb := payload->'details';
  position_key text;
  pilot_id uuid;
  positions jsonb := '{}';
  leg jsonb;
  legs jsonb := '[]';
  origin jsonb;
  destination jsonb;
  first_day date;
  last_day date;
  moment text;
  prior text;
  result uuid;
begin
  if actor is null then raise insufficient_privilege; end if;
  select * into plane from public.aircraft a where a.id=plane_id and a.account_id=(actor->>'account')::uuid
    and (actor->>'type'='account' or a.aircraft_owner_id=(actor->>'owner')::uuid) for update;
  if not found then raise insufficient_privilege; end if;
  if event_id is not null then
    select * into previous from private.schedule_events e where e.id=event_id and e.aircraft_id=plane.id
      and e.account_id=plane.account_id and e.revision=expected_revision
      and (actor->>'type'='account' or (e.owner_id=plane.aircraft_owner_id and e.kind='Flight')) for update;
    if not found then raise exception 'stale' using errcode='P0002'; end if;
    if payload is null then
      delete from private.schedule_events where id=event_id;
      return event_id;
    end if;
    if kind is distinct from previous.kind then raise insufficient_privilege; end if;
  end if;
  if jsonb_typeof(details) is distinct from 'object' or octet_length(details::text)>900000 then
    raise check_violation;
  end if;
  if kind='Flight' then
    if not coalesce(jsonb_typeof(details->'legs')='array' and jsonb_typeof(details->'crew')='array'
      and case details->>'trip'
        when 'Round trip' then jsonb_array_length(details->'legs')=2
        when 'One way' then jsonb_array_length(details->'legs')=1
        when 'Multi-leg' then jsonb_array_length(details->'legs') between 2 and 10 else false end,false)
      then raise check_violation; end if;
    if exists(select from jsonb_array_elements(details->'crew') m where jsonb_typeof(m)<>'string')
      or jsonb_array_length(details->'crew')<>(select count(distinct m::uuid) from jsonb_array_elements_text(details->'crew') m)
      then raise check_violation; end if;
    -- Keep unpositioned legacy crew. A retained assignment cannot be promoted after revocation.
    foreach position_key in array array['pic','sic'] loop
      pilot_id := (case when details ? position_key then details->>position_key
        when details->'crew' ? (previous.details->>position_key) then previous.details->>position_key end)::uuid;
      if pilot_id is null then continue; end if;
      if not (details->'crew' ? pilot_id::text) or positions->>'pic'=pilot_id::text then raise check_violation; end if;
      if previous.details->>position_key is distinct from pilot_id::text and not exists(
        select from private.schedule_crew(actor) c where c.id=pilot_id and plane.id=any(c.aircraft)
      ) then raise insufficient_privilege; end if;
      positions := positions || jsonb_build_object(position_key,pilot_id);
    end loop;
    if exists(select from jsonb_array_elements_text(details->'crew') m
        where not exists(select from private.schedule_crew(actor) c where c.id=m::uuid
          and (c.owner is null or c.owner=plane.aircraft_owner_id)
          and (c.aircraft is null or plane.id=any(c.aircraft)))
        and not coalesce(previous.details->'crew' ? m,false))
      then raise insufficient_privilege; end if;
    for leg in select * from jsonb_array_elements(details->'legs') loop
      origin := private.schedule_airport(leg->'from');
      destination := private.schedule_airport(leg->'to');
      moment := (leg->>'date')||'T'||(leg->>'time');
      if origin is null or destination is null or not coalesce(
        moment ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):(00|15|30|45)$'
        and leg->>'reference' in ('Departure','Arrival')
        and jsonb_typeof(leg->'passengers')='array' and jsonb_typeof(leg->'requirements')='array',false)
        or moment < prior then raise check_violation; end if;
      if exists(select from jsonb_array_elements(leg->'passengers') p
          where not private.schedule_fields_valid(p,'{email,first,middle,last,phone}','{birth}')
            or jsonb_typeof(p->'documents') is distinct from 'array'
            or exists(select from jsonb_array_elements(p->'documents') d
              where not private.schedule_fields_valid(d,'{type,number,nationality}','{issued,expires}')
                or not private.schedule_files_valid(d->'files'))
            or coalesce(p->>'email','') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')
        or exists(select from jsonb_array_elements(leg->'requirements') r
          where not private.schedule_fields_valid(r,'{type,description,vendor}') or nullif(btrim(r->>'type'),'') is null or nullif(btrim(r->>'description'),'') is null)
        then raise check_violation; end if;
      if details->>'trip'='Round trip' and prior is not null and
        (origin<>legs#>'{0,to}' or destination<>legs#>'{0,from}') then raise check_violation; end if;
      last_day := (leg->>'date')::date;
      first_day := coalesce(first_day,last_day);
      prior := moment;
      legs := legs || jsonb_build_object('from',origin,'to',destination,'date',last_day,
        'time',leg->>'time','reference',leg->>'reference','passengers',leg->'passengers','requirements',leg->'requirements');
    end loop;
    details := jsonb_build_object('legs',legs,'crew',details->'crew','trip',details->>'trip') || positions;
  elsif kind='Maintenance' then
    if actor->>'type'<>'account' then raise insufficient_privilege; end if;
    if not coalesce(nullif(btrim(details->>'title'),'') is not null
      and details->>'start' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and details->>'days' ~ '^[1-9][0-9]*$' and details->>'before' ~ '^[0-9]+$'
      and details->>'after' ~ '^[0-9]+$' and private.schedule_files_valid(details->'files')
      and private.schedule_fields_valid(details,'{title,mro,detail,start,days,before,after}'),false)
      then raise check_violation; end if;
    first_day := (details->>'start')::date;
    last_day := first_day+(details->>'days')::integer;
    if last_day>date '9999-12-31' then raise check_violation; end if;
    details := (details-'legs') || jsonb_build_object('location',private.schedule_airport(details->'location'));
  else raise check_violation;
  end if;
  if not coalesce(allow_overlap,false) and exists(select from private.schedule_events e
    where e.aircraft_id=plane.id and e.id is distinct from event_id and e.starts<=last_day and e.ends>=first_day
      and (mutation.kind='Maintenance' or e.kind='Maintenance')
      and (actor->>'type'='account' or e.owner_id=plane.aircraft_owner_id))
    then raise exception 'overlap' using errcode='23P01'; end if;
  if event_id is null then
    insert into private.schedule_events(aircraft_id,account_id,owner_id,kind,starts,ends,details,created_by)
      values(plane.id,plane.account_id,plane.aircraft_owner_id,kind,first_day,last_day,details,auth.uid())
      returning id into result;
    return result;
  end if;
  update private.schedule_events set details=mutation.details, starts=first_day, ends=last_day,
    revision=gen_random_uuid(),updated_at=now() where id=event_id;
  return event_id;
end;
$$;
