-- A completed leg is the source of truth. Never copy scheduled counts into daily totals.
create table private.aircraft_logbooks (
  id uuid primary key default gen_random_uuid(),
  revision uuid not null default gen_random_uuid(),
  account_id uuid not null references public.accounts on delete cascade,
  owner_id uuid not null,
  aircraft_id uuid not null,
  registration text not null,
  aircraft_type text not null references public.aircraft_types,
  -- Keep completed activity independent of later edits or removal of the plan.
  event_id uuid not null,
  route_key text not null,
  origin text not null,
  destination text not null,
  scheduled date not null,
  timing text not null,
  crew uuid[] not null,
  member uuid not null references public.users on delete cascade,
  flown date not null check (isfinite(flown) and flown>=date '0001-01-01'),
  takeoff_day integer not null check (takeoff_day>=0),
  takeoff_night integer not null check (takeoff_night>=0),
  landing_day integer not null check (landing_day>=0),
  landing_night integer not null check (landing_night>=0),
  updated_by uuid not null,
  updated_at timestamptz not null default now(),
  check (greatest(landing_day,landing_night)>0),
  unique(event_id,route_key)
);
create index aircraft_logbooks_history on private.aircraft_logbooks(member,aircraft_type,flown);
create index aircraft_logbooks_scope on private.aircraft_logbooks(account_id,owner_id);
alter table private.aircraft_logbooks enable row level security;
revoke all on private.aircraft_logbooks from public,anon,authenticated,service_role;

-- Both writers take the pilot activity lock before checking for overlapping daily totals.
create function private.check_activity_overlap() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_table_name='aircraft_logbooks' then
    if exists(select from private.pilot_activity a where a.member=new.member and a.account_id=new.account_id
      and a.aircraft_type=new.aircraft_type and a.flown=new.flown and a.source='internal')
      then raise exclusion_violation; end if;
  elsif new.source='internal' and exists(select from private.aircraft_logbooks b
    where b.member=new.member and b.account_id=new.account_id and b.aircraft_type=new.aircraft_type and b.flown=new.flown)
    then raise exclusion_violation;
  end if;
  return new;
end;
$$;
create trigger check_manual_overlap before insert or update on private.pilot_activity
  for each row execute function private.check_activity_overlap();
create trigger check_logbook_overlap before insert or update on private.aircraft_logbooks
  for each row execute function private.check_activity_overlap();

create view private.completed_activity with (security_invoker=true) as
  select id,revision,account_id,member,aircraft_type,flown,source,takeoff_day,takeoff_night,landing_day,landing_night,
    null::text as registration from private.pilot_activity
  union all
  select id,revision,account_id,member,aircraft_type,flown,'logbook',takeoff_day,takeoff_night,landing_day,landing_night,
    registration from private.aircraft_logbooks;
revoke all on private.completed_activity from public,anon,authenticated,service_role;

-- Both activity entry points use the same directory and role boundary.
create function private.activity_account(actor jsonb, pilot uuid) returns uuid
language sql stable set search_path='' as $$
  select u.account_id from public.users u
    where u.id=pilot and private.in_directory(actor,u.account_id,u.aircraft_owner_id)
      and exists(select from public.user_roles where user_id=u.id and role_code='pilot')
      and (actor->>'level'='superadmin' or (actor->>'level'='admin'
        and not exists(select from public.user_roles where user_id=u.id and role_code='superadmin')));
$$;
revoke all on function private.activity_account(jsonb,uuid) from public,anon,authenticated,service_role;

create or replace function private.manage_pilot_activity(target uuid, operation text, record_id uuid,
  expected_revision uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor jsonb;
  tenant uuid;
  d private.pilot_activity;
begin
  if operation <> 'list' then perform pg_advisory_xact_lock(18261227); end if;
  actor := private.directory_access();
  tenant := private.activity_account(actor,target);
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
  return coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(a)-'{account_id,member}'::text[])
      order by a.flown desc,a.aircraft_type,a.source)
    from private.completed_activity a where a.member=target and a.account_id=tenant),'[]');
end;
$$;

create or replace function private.landing_currency(plane_id uuid,pilots uuid[],days date[])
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
    'history',exists(select from private.completed_activity h where h.member=p and h.account_id=plane.account_id
      and h.aircraft_type=plane.aircraft_type and h.flown<day),
    'counts',jsonb_build_object('takeoff_day',totals.td,'takeoff_night',totals.tn,'landing_day',totals.ld,
      'landing_night',totals.ln,'total',totals.ld+totals.ln))) into checks
    from unnest(pilots) p cross join (select distinct unnest(days) as day) dates
    cross join lateral (select coalesce(sum(a.takeoff_day),0) td,coalesce(sum(a.takeoff_night),0) tn,
      coalesce(sum(a.landing_day),0) ld,coalesce(sum(a.landing_night),0) ln
      from private.completed_activity a where a.member=p and a.account_id=plane.account_id
        and a.aircraft_type=plane.aircraft_type and a.flown<day
        and a.flown>=day-least(settings.landing_window_days,day-date '0001-01-01')) totals;
  return jsonb_build_object('type',plane.aircraft_type,'configured',true,'window',settings.landing_window_days,
    'requireSic',settings.sic_landing_currency,'minimums',minimums,'checks',checks);
end;
$$;

-- Identify repeated routes within a trip without tying unrelated legs to their array index.
create view private.planned_logbooks with (security_invoker=true) as
select e.id event_id,e.revision,e.account_id,e.owner_id,a.id aircraft_id,a.registration,a.aircraft_type,
  concat_ws(':',l#>>'{from,id}',l#>>'{to,id}',row_number() over
    (partition by e.id,l#>>'{from,id}',l#>>'{to,id}' order by n)) route_key,
  l#>>'{from,ident}' origin,l#>>'{to,ident}' destination,(l->>'date')::date scheduled,
  (l->>'time') || ' UTC · ' || (l->>'reference') timing,
  array(select jsonb_array_elements_text(e.details->'crew')::uuid) crew
from private.schedule_events e join public.aircraft a on a.id=e.aircraft_id and a.account_id=e.account_id
  and a.aircraft_owner_id=e.owner_id and a.uses_aircraft_logbook
cross join lateral jsonb_array_elements(e.details->'legs') with ordinality legs(l,n)
where e.kind='Flight';
revoke all on private.planned_logbooks from public,anon,authenticated,service_role;

create function private.logbook_pilots(actor jsonb)
returns table(id uuid, aircraft uuid[]) language sql stable set search_path='' as $$
  select c.id,c.aircraft from private.schedule_crew(actor) c
    where c.aircraft is not null and private.activity_account(actor,c.id) is not null;
$$;

create function private.aircraft_logbooks_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  actor jsonb := private.schedule_actor();
begin
  if actor is null then raise insufficient_privilege; end if;
  return (with eligible as materialized (select * from private.logbook_pilots(actor)), entries as (
    select p.*,null::uuid as member,null::date as flown,null::int as takeoff_day,null::int as takeoff_night,
      null::int as landing_day,null::int as landing_night
    from private.planned_logbooks p where p.account_id=(actor->>'account')::uuid
      and (actor->>'type'='account' or p.owner_id=(actor->>'owner')::uuid)
      and not exists(select from private.aircraft_logbooks b where b.event_id=p.event_id and b.route_key=p.route_key)
    union all
    select b.event_id,b.revision,b.account_id,b.owner_id,b.aircraft_id,b.registration,b.aircraft_type,b.route_key,
      b.origin,b.destination,b.scheduled,b.timing,b.crew,b.member,b.flown,b.takeoff_day,b.takeoff_night,b.landing_day,b.landing_night
    from private.aircraft_logbooks b where b.account_id=(actor->>'account')::uuid
      and (actor->>'type'='account' or b.owner_id=(actor->>'owner')::uuid)
  )
  select coalesce(jsonb_agg((to_jsonb(e)-'{account_id,owner_id,crew,aircraft_id}'::text[])
    || jsonb_build_object('pilots',array(select p.id from eligible p
        where p.id=any(e.crew) and e.aircraft_id=any(p.aircraft)),
      'pilot',u.full_name) order by e.scheduled desc,e.event_id,e.route_key),'[]')
  from entries e left join public.users u on u.id=e.member and u.account_id=e.account_id);
end;
$$;

create function private.change_aircraft_logbook(trip uuid,route text,expected_revision uuid,operation text,payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor jsonb;
  entry private.aircraft_logbooks;
  d private.aircraft_logbooks;
  eligible uuid[];
begin
  perform pg_advisory_xact_lock(18261227);
  actor := private.schedule_actor();
  if actor is null or actor->>'level' not in ('admin','superadmin') then raise insufficient_privilege; end if;
  if operation='create' then
    perform from private.schedule_events e where e.id=trip and e.account_id=(actor->>'account')::uuid
      and (actor->>'type'='account' or e.owner_id=(actor->>'owner')::uuid) and e.revision=expected_revision for update;
    if not found then raise serialization_failure; end if;
    select p.event_id,p.account_id,p.owner_id,p.aircraft_id,p.registration,p.aircraft_type,p.route_key,
      p.origin,p.destination,p.scheduled,p.timing,p.crew
    into entry.event_id,entry.account_id,entry.owner_id,entry.aircraft_id,entry.registration,entry.aircraft_type,
      entry.route_key,entry.origin,entry.destination,entry.scheduled,entry.timing,entry.crew
    from private.planned_logbooks p where p.event_id=trip and p.route_key=route;
    if not found then raise serialization_failure; end if;
  elsif operation in ('edit','delete') then
    select * into entry from private.aircraft_logbooks b where b.event_id=trip and b.route_key=route
      and b.revision=expected_revision and b.account_id=(actor->>'account')::uuid
      and (actor->>'type'='account' or b.owner_id=(actor->>'owner')::uuid) for update;
    if not found then raise serialization_failure; end if;
  else raise invalid_parameter_value;
  end if;
  eligible := array(select p.id from private.logbook_pilots(actor) p
    where p.id=any(entry.crew) and entry.aircraft_id=any(p.aircraft));
  if entry.member is not null and not (entry.member=any(eligible)) then raise insufficient_privilege; end if;
  if operation='delete' then
    delete from private.aircraft_logbooks where id=entry.id;
    return;
  end if;
  if not coalesce(jsonb_typeof(payload)='object' and payload->>'flown' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and (payload->>'flown')::date <= (now() at time zone 'UTC')::date
    and not exists(select from unnest(array['takeoff_day','takeoff_night','landing_day','landing_night']) k
      where jsonb_typeof(payload->k) is distinct from 'number' or payload->>k !~ '^[0-9]+$'),false)
    then raise check_violation; end if;
  select * into d from jsonb_populate_record(null::private.aircraft_logbooks,payload);
  if d.member is null or not (d.member=any(eligible))
    then raise insufficient_privilege; end if;
  if operation='create' then
    insert into private.aircraft_logbooks(event_id,account_id,owner_id,aircraft_id,registration,aircraft_type,
      route_key,origin,destination,scheduled,timing,crew,member,flown,takeoff_day,takeoff_night,landing_day,landing_night,updated_by)
    values(trip,entry.account_id,entry.owner_id,entry.aircraft_id,entry.registration,entry.aircraft_type,
      route,entry.origin,entry.destination,entry.scheduled,entry.timing,entry.crew,d.member,d.flown,d.takeoff_day,d.takeoff_night,
      d.landing_day,d.landing_night,auth.uid());
  else
    update private.aircraft_logbooks set member=d.member,flown=d.flown,takeoff_day=d.takeoff_day,
      takeoff_night=d.takeoff_night,landing_day=d.landing_day,landing_night=d.landing_night,
      updated_by=auth.uid(),updated_at=now(),revision=gen_random_uuid() where id=entry.id;
  end if;
end;
$$;

create function public.aircraft_logbooks_list() returns jsonb language sql stable security invoker set search_path='' as $$
  select private.aircraft_logbooks_list();
$$;
create function public.change_aircraft_logbook(trip uuid,route text,expected_revision uuid,operation text,payload jsonb)
returns void language sql security invoker set search_path='' as $$
  select private.change_aircraft_logbook(trip,route,expected_revision,operation,payload);
$$;
revoke all on function private.check_activity_overlap(),private.logbook_pilots(jsonb),
  private.aircraft_logbooks_list(),public.aircraft_logbooks_list(),
  private.change_aircraft_logbook(uuid,text,uuid,text,jsonb),public.change_aircraft_logbook(uuid,text,uuid,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function private.aircraft_logbooks_list(),public.aircraft_logbooks_list(),
  private.change_aircraft_logbook(uuid,text,uuid,text,jsonb),public.change_aircraft_logbook(uuid,text,uuid,text,jsonb)
  to authenticated;
