-- A trip is one atomic record. Calendar legs and intervening locations are
-- projections, so editing/deleting a trip never leaves orphan calendar rows.
create table private.schedule_events (
  id uuid primary key default gen_random_uuid(),
  revision uuid not null default gen_random_uuid(),
  aircraft_id uuid not null references public.aircraft(id) on delete restrict,
  account_id uuid not null references public.accounts(id),
  owner_id uuid not null references public.aircraft_owners(id),
  kind text not null check (kind in ('Flight','Maintenance')),
  starts date not null,
  ends date not null check (ends >= starts),
  details jsonb not null,
  created_by uuid not null,
  updated_at timestamptz not null default now()
);
create index schedule_aircraft_dates on private.schedule_events(aircraft_id, ends, starts);
create index schedule_account_owner on private.schedule_events(account_id, owner_id, ends);
create index schedule_owner on private.schedule_events(owner_id);
alter table private.schedule_events enable row level security;
revoke all on private.schedule_events from public, anon, authenticated;

create function private.schedule_actor()
returns jsonb language sql stable security definer set search_path = '' as $$
  select actor from private.directory_access() actor
  where actor->>'type' in ('account','aircraft_owner')
    and (not exists (select from public.user_roles where user_id = auth.uid() and role_code = 'dispatcher')
      or exists (select from public.user_roles where user_id = auth.uid() and role_code = 'pilot'));
$$;

create function private.schedule_crew(actor jsonb)
returns table (id uuid, name text, owner uuid, roles text[])
language sql stable set search_path = '' as $$
  select u.id, coalesce(nullif(u.full_name,''), nullif(concat_ws(' ',u.first_name,u.last_name),''),'Crew member'),
    u.aircraft_owner_id, array_agg(r.display_name order by r.code)
  from public.users u join public.user_roles ur on ur.user_id=u.id join public.roles r on r.code=ur.role_code
  where u.status='active' and u.account_id=(actor->>'account')::uuid
    and (actor->>'type'='account' or u.aircraft_owner_id=(actor->>'owner')::uuid)
    and r.code in ('pilot','technician','flight_attendant')
  group by u.id;
$$;

create function private.scheduling_access(with_fleet boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('account',actor->>'account','isAccount',actor->>'type'='account',
    'planes',case when with_fleet then array(
      select jsonb_build_object('id',a.id,'registration',a.registration,'type',a.aircraft_type,
        'color',a.scheduling_color,'owner',o.id,'ownerName',o.aircraft_owner_name)
      from public.aircraft a join public.aircraft_owners o on o.id=a.aircraft_owner_id and o.account_id=a.account_id
      where a.account_id=(actor->>'account')::uuid
        and (actor->>'type'='account' or o.id=(actor->>'owner')::uuid)
      order by a.registration) end,
    'crew',case when with_fleet then array(select to_jsonb(c) from private.schedule_crew(actor) c order by c.name) end)
  from private.schedule_actor() actor where actor is not null;
$$;

-- Return only calendar fields for the visible period. Contact information,
-- requirements and attachments are fetched only when opening one event.
create function private.read_schedule(first_day date, event_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor jsonb := private.schedule_actor();
  result jsonb;
begin
  if actor is null then raise insufficient_privilege; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'revision',e.revision,'plane',a.id,
    'kind',e.kind,'start',e.starts,'end',e.ends,'title',e.details->>'title',
    'legs',array(select jsonb_build_object('date',l->>'date','time',l->>'time','reference',l->>'reference',
        'from',coalesce(l#>>'{from,iata_code}',l#>>'{from,ident}'),
        'to',coalesce(l#>>'{to,iata_code}',l#>>'{to,ident}'))
      from jsonb_array_elements(e.details->'legs') l),
    'details',case when event_id is not null and (e.kind='Flight' or actor->>'type'='account') then e.details end)
    order by e.starts,e.id),'[]') into result
  from private.schedule_events e join public.aircraft a on a.id=e.aircraft_id and a.account_id=e.account_id
  where e.account_id=(actor->>'account')::uuid
    and (actor->>'type'='account' or (e.owner_id=(actor->>'owner')::uuid and a.aircraft_owner_id=e.owner_id))
    and ((event_id is null and e.ends>=first_day and e.starts<first_day+42) or e.id=event_id);
  return result;
end;
$$;

create function private.schedule_airport(value jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(a)-'search_text' from public.airports a where a.id=(value->>'id')::integer;
$$;

-- The RPC is callable without the form. Check nested fields and file signatures
-- before another user can open a shared trip.
create function private.schedule_files_valid(files jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  item jsonb;
  bytes bytea;
  prefix text;
begin
  if jsonb_typeof(files) is distinct from 'array' then return false; end if;
  for item in select * from jsonb_array_elements(files) loop
    if jsonb_typeof(item->'name') is distinct from 'string' or jsonb_typeof(item->'data') is distinct from 'string'
      then return false; end if;
    prefix := split_part(item->>'data',',',1);
    bytes := decode(split_part(item->>'data',',',2),'base64');
    if length(bytes)>153600 or not (case prefix
      when 'data:application/pdf;base64' then starts_with(encode(substr(bytes,1,5),'hex'),'255044462d')
      when 'data:image/jpeg;base64' then encode(substr(bytes,1,3),'hex')='ffd8ff'
      when 'data:image/png;base64' then encode(substr(bytes,1,8),'hex')='89504e470d0a1a0a'
      else false end) then return false; end if;
  end loop;
  return true;
end;
$$;

create function private.schedule_fields_valid(item jsonb, fields text[], dates text[] default '{}')
returns boolean language sql immutable set search_path = '' as $$
  select not exists(select from unnest(fields||dates) k where jsonb_typeof(item->k) is distinct from 'string')
    and not exists(select from unnest(dates) k where item->>k<>'' and
      (item->>k !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (item->>k)::date is null));
$$;

create function private.change_schedule(plane_id uuid, event_id uuid, expected_revision uuid,
  payload jsonb, allow_overlap boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
<<mutation>>
declare
  actor jsonb := private.schedule_actor();
  plane public.aircraft;
  previous private.schedule_events;
  kind text := payload->>'kind';
  details jsonb := payload->'details';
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
    if exists(select from jsonb_array_elements_text(details->'crew') m
        where not exists(select from private.schedule_crew(actor) c where c.id=m::uuid
          and (c.owner is null or c.owner=plane.aircraft_owner_id))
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
    details := jsonb_build_object('legs',legs,'crew',details->'crew','trip',details->>'trip');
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

create function public.scheduling_access(with_fleet boolean default false)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.scheduling_access(with_fleet);
$$;
create function public.read_schedule(first_day date default null,event_id uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.read_schedule(first_day,event_id);
$$;
create function public.change_schedule(plane_id uuid,event_id uuid,expected_revision uuid,payload jsonb,allow_overlap boolean)
returns uuid language sql security invoker set search_path = '' as $$
  select private.change_schedule(plane_id,event_id,expected_revision,payload,allow_overlap);
$$;

revoke all on function private.schedule_files_valid(jsonb),private.schedule_fields_valid(jsonb,text[],text[]),
  private.schedule_actor(),private.schedule_crew(jsonb),private.schedule_airport(jsonb),
  private.scheduling_access(boolean),private.read_schedule(date,uuid),private.change_schedule(uuid,uuid,uuid,jsonb,boolean),
  public.scheduling_access(boolean),public.read_schedule(date,uuid),public.change_schedule(uuid,uuid,uuid,jsonb,boolean)
  from public,anon,authenticated;
grant execute on function private.scheduling_access(boolean),private.read_schedule(date,uuid),
  private.change_schedule(uuid,uuid,uuid,jsonb,boolean),public.scheduling_access(boolean),public.read_schedule(date,uuid),
  public.change_schedule(uuid,uuid,uuid,jsonb,boolean) to authenticated;
