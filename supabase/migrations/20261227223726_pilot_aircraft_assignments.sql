-- Pilot assignments are distinct from type ratings, default aircraft and flight history.
create table private.pilot_aircraft (
  user_id uuid not null,
  role_code text not null default 'pilot' check (role_code='pilot'),
  aircraft_id uuid not null references public.aircraft(id) on delete cascade,
  primary key (user_id, aircraft_id),
  foreign key (user_id, role_code) references public.user_roles(user_id, role_code) on delete cascade
);
create index pilot_aircraft_plane_idx on private.pilot_aircraft(aircraft_id);
alter table private.pilot_aircraft enable row level security;
revoke all on private.pilot_aircraft from public, anon, authenticated, service_role;

-- The caller has already authorized the directory write. Use the stored organization
-- for edits and the verified invitation scope for new identities.
create function private.set_pilot_aircraft(member uuid, d jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  tenant uuid;
  proprietor uuid;
  planes uuid[];
  matched integer;
begin
  -- Older clients omit this field. A removed Pilot role cascades independently.
  if not d ? 'aircraft' then return; end if;
  if jsonb_typeof(d->'aircraft') is distinct from 'array' then raise invalid_parameter_value; end if;
  planes := array(select jsonb_array_elements_text(d->'aircraft')::uuid);
  if member is null then
    tenant := (d->>'account')::uuid;
    proprietor := (d->>'owner')::uuid;
  else
    select account_id, aircraft_owner_id into strict tenant, proprietor from public.users where id=member;
  end if;
  if cardinality(planes)>0 then
    if tenant is null or not (d->'codes' ? 'pilot') then raise insufficient_privilege; end if;
    perform from public.aircraft a where a.id=any(planes) and a.account_id=tenant
      and a.aircraft_owner_id is not null and (proprietor is null or a.aircraft_owner_id=proprietor)
      order by a.id for share;
    get diagnostics matched = row_count;
    if matched<>cardinality(planes) then
      raise exception 'Invalid aircraft selection' using errcode='J1802';
    end if;
  end if;
  -- Check before sending the invitation, then recheck when the ticket is consumed.
  if member is null then return; end if;
  delete from private.pilot_aircraft where user_id=member and not (aircraft_id=any(planes));
  insert into private.pilot_aircraft(user_id,aircraft_id)
    select member, unnest(planes) on conflict do nothing;
end;
$$;

-- Do not carry owner-specific assignments over to a different owner.
create function private.prune_pilot_aircraft()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.pilot_aircraft p using public.users u
  where p.aircraft_id=new.id and p.user_id=u.id and
    (u.account_id is distinct from new.account_id or
      (u.aircraft_owner_id is not null and u.aircraft_owner_id is distinct from new.aircraft_owner_id));
  return new;
end;
$$;
create trigger prune_pilot_aircraft after update of aircraft_owner_id, account_id on public.aircraft
  for each row when (old.aircraft_owner_id is distinct from new.aircraft_owner_id or old.account_id is distinct from new.account_id)
  execute function private.prune_pilot_aircraft();
revoke all on function private.prune_pilot_aircraft(),private.set_pilot_aircraft(uuid,jsonb)
  from public,anon,authenticated,service_role;

create or replace function private.user_directory()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor jsonb := private.directory_access();
  manager boolean := actor->>'level' in ('admin','superadmin');
begin
  if actor is null or actor->>'level' = 'denied' then
    raise insufficient_privilege;
  end if;
  return jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id, 'revision', u.revision, 'first', u.first_name, 'last', u.last_name,
        'name', coalesce(nullif(u.full_name,''), nullif(concat_ws(' ',u.first_name,u.last_name),''), au.email),
        'email', au.email, 'phone', coalesce(u.phone_international_number,''),
        'type', u.user_type, 'account', u.account_id, 'owner', u.aircraft_owner_id,
        'organization', coalesce(o.aircraft_owner_name,a.account_name,'JetOrganizer'),
        'createdAt', u.created_at, 'status', u.status, 'pending', au.email_confirmed_at is null,
        'aircraft', array(select p.aircraft_id from private.pilot_aircraft p
          where manager and p.user_id=u.id order by p.aircraft_id),
        'codes', array(select role_code from public.user_roles where user_id=u.id order by role_code)
      ) order by u.created_at desc,u.id)
      from public.users u join auth.users au on au.id=u.id
      left join public.accounts a on a.id=u.account_id
      left join public.aircraft_owners o on o.id=u.aircraft_owner_id
      where private.in_directory(actor,u.account_id,u.aircraft_owner_id)
    ),'[]'),
    'aircraft', coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'registration',a.registration,'type',a.aircraft_type,'account',a.account_id,
        'owner',a.aircraft_owner_id,'ownerName',o.aircraft_owner_name) order by a.registration)
      from public.aircraft a join public.aircraft_owners o on o.id=a.aircraft_owner_id and o.account_id=a.account_id
      where manager and private.in_directory(actor,a.account_id,a.aircraft_owner_id)),'[]'),
    'roles', (select jsonb_object_agg(code,display_name) from public.roles),
    'accounts', coalesce((select jsonb_object_agg(id,account_name) from public.accounts
      where manager and actor->>'type'='jetorg' and status='active'),'{}'),
    'owners', coalesce((select jsonb_object_agg(id,aircraft_owner_name) from public.aircraft_owners
      where manager and actor->>'type'='account' and account_id=(actor->>'account')::uuid and status='active'),'{}')
  );
end;
$$;

create or replace function private.change_directory_user(target_id uuid, expected_revision uuid, details jsonb, remove_user boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_directory_write(auth.uid(),target_id,expected_revision,details,
    case when remove_user then 'delete' else 'edit' end);
  if remove_user then
    -- Delete in the same transaction as the role check. The existing FK
    -- cascades to the profile and roles. Storage ownership may block deletion.
    delete from auth.users where id=target_id;
    return;
  end if;
  update public.users set first_name=details->>'first',last_name=details->>'last',
    full_name=concat_ws(' ',details->>'first',details->>'last'),
    phone_international_number=details->>'phone', phone_country_code=details->>'country',
    phone_national_number=details->>'national', status=details->>'status', revision=gen_random_uuid()
    where id=target_id;
  delete from public.user_roles where user_id=target_id and not (details->'codes' ? role_code);
  insert into public.user_roles(user_id,role_code)
    select target_id,jsonb_array_elements_text(details->'codes') on conflict do nothing;
  perform private.set_pilot_aircraft(target_id,details);
end;
$$;

create or replace function private.prepare_directory_invite(actor_id uuid, address text, details jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  token uuid;
begin
  perform private.check_directory_write(actor_id,null,null,details,'invite');
  perform private.set_pilot_aircraft(null,details);
  if exists(select from auth.users where lower(email)=lower(address)) then raise unique_violation; end if;
  delete from private.directory_invites where expires_at<=now();
  insert into private.directory_invites(actor,email,details) values(actor_id,lower(address),details)
    returning ticket into token;
  return token;
end;
$$;

create or replace function private.attach_invited_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  reservation private.directory_invites;
  d jsonb;
begin
  perform pg_advisory_xact_lock(18261227);
  delete from private.directory_invites
    where ticket=(new.raw_user_meta_data->>'jet_invite')::uuid and email=lower(new.email) and expires_at>now()
    returning * into reservation;
  if not found then raise insufficient_privilege; end if;
  d := reservation.details;
  perform private.check_directory_write(reservation.actor,null,null,d,'invite');
  insert into public.users(id,user_type,account_id,aircraft_owner_id,first_name,last_name,full_name,
    phone_international_number,phone_country_code,phone_national_number,created_by,current_logbook_number)
  values(new.id,d->>'type',(d->>'account')::uuid,(d->>'owner')::uuid,d->>'first',d->>'last',
    concat_ws(' ',d->>'first',d->>'last'),d->>'phone',d->>'country',d->>'national',reservation.actor,
    case when private.directory_actor(reservation.actor)->>'type'='account' then 1 end);
  insert into public.user_roles(user_id,role_code) select new.id,jsonb_array_elements_text(d->'codes');
  perform private.set_pilot_aircraft(new.id,d);
  return new;
end;
$$;


-- NULL aircraft keeps the existing owner rules for non-pilot crew. An empty
-- pilot list never authorizes a new assignment. Owners only see their own IDs.
drop function private.schedule_crew(jsonb);
create function private.schedule_crew(actor jsonb)
returns table (id uuid, name text, owner uuid, roles text[], aircraft uuid[])
language sql stable set search_path = '' as $$
  with members as (
    select u.id, coalesce(nullif(u.full_name,''),nullif(concat_ws(' ',u.first_name,u.last_name),''),'Crew member') as name,
      u.aircraft_owner_id as owner, array_agg(r.display_name order by r.code) as roles,
      case when bool_or(r.code='pilot') then array(
        select a.id from private.pilot_aircraft p join public.aircraft a on a.id=p.aircraft_id
        where p.user_id=u.id and a.account_id=u.account_id
          and (u.aircraft_owner_id is null or a.aircraft_owner_id=u.aircraft_owner_id)
          and (actor->>'type'='account' or a.aircraft_owner_id=(actor->>'owner')::uuid)
        order by a.id
      ) end as aircraft
    from public.users u join public.user_roles ur on ur.user_id=u.id join public.roles r on r.code=ur.role_code
    where u.status='active' and u.account_id=(actor->>'account')::uuid
      and r.code in ('pilot','technician','flight_attendant')
    group by u.id
  )
  select * from members m where actor->>'type'='account' or m.owner=(actor->>'owner')::uuid
    or cardinality(m.aircraft)>0;
$$;
revoke all on function private.schedule_crew(jsonb) from public,anon,authenticated,service_role;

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
