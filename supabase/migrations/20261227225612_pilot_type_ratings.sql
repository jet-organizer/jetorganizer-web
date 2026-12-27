-- A rating can exist without any aircraft. Do not infer qualifications from prior assignments.
create table private.pilot_type_ratings (
  user_id uuid not null,
  role_code text not null default 'pilot' check (role_code='pilot'),
  aircraft_type text not null references public.aircraft_types(aircraft_type),
  primary key (user_id, aircraft_type),
  foreign key (user_id,role_code) references public.user_roles(user_id,role_code) on delete cascade
);
create index pilot_type_ratings_type_idx on private.pilot_type_ratings(aircraft_type);
alter table private.pilot_type_ratings enable row level security;
revoke all on private.pilot_type_ratings from public,anon,authenticated,service_role;

-- Called before reserving an invitation, again when Auth consumes it, and on profile edits.
create or replace function private.set_pilot_aircraft(member uuid, d jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  tenant uuid;
  proprietor uuid;
  planes uuid[];
  ratings text[];
  matched integer;
begin
  if member is null then
    tenant := (d->>'account')::uuid;
    proprietor := (d->>'owner')::uuid;
  else
    select account_id, aircraft_owner_id into strict tenant, proprietor from public.users where id=member;
  end if;
  if d ? 'ratings' and jsonb_typeof(d->'ratings') is distinct from 'array' then
    raise exception 'Invalid type ratings' using errcode='J1803';
  end if;
  if d ? 'aircraft' and jsonb_typeof(d->'aircraft') is distinct from 'array' then raise invalid_parameter_value; end if;
  ratings := array(select jsonb_array_elements_text(d->'ratings'));
  planes := array(select jsonb_array_elements_text(d->'aircraft')::uuid);
  if tenant is null or not (d->'codes' ? 'pilot') then
    if cardinality(ratings)>0 or cardinality(planes)>0 then raise insufficient_privilege; end if;
    -- Both lists cascade when the Pilot role is removed.
    return;
  end if;
  if cardinality(ratings)=0 or cardinality(ratings)<>(
    select count(*) from public.aircraft_types where aircraft_type=any(ratings)
  ) then raise exception 'Invalid type ratings' using errcode='J1803'; end if;
  -- Do not let a partial update silently clear existing registrations.
  if member is not null and not d ? 'aircraft' then
    planes := array(select aircraft_id from private.pilot_aircraft where user_id=member);
  end if;
  if cardinality(planes)>0 then
    perform from public.aircraft a where a.id=any(planes) and a.account_id=tenant
      and a.aircraft_owner_id is not null and (proprietor is null or a.aircraft_owner_id=proprietor)
      order by a.id for share;
    get diagnostics matched = row_count;
    if matched<>cardinality(planes) then
      raise exception 'Invalid aircraft selection' using errcode='J1802';
    end if;
    if exists(select from public.aircraft where id=any(planes) and not (aircraft_type=any(ratings))) then
      raise exception 'Missing aircraft type rating' using errcode='J1804';
    end if;
  end if;
  if member is null then return; end if;
  delete from private.pilot_aircraft where user_id=member and not (aircraft_id=any(planes));
  delete from private.pilot_type_ratings where user_id=member and not (aircraft_type=any(ratings));
  insert into private.pilot_type_ratings(user_id,aircraft_type)
    select member, unnest(ratings) on conflict do nothing;
  insert into private.pilot_aircraft(user_id,aircraft_id)
    select member, unnest(planes) on conflict do nothing;
end;
$$;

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
        'ratings', array(select t.aircraft_type from private.pilot_type_ratings t
          where manager and t.user_id=u.id order by t.aircraft_type),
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
    'aircraftTypes', array(select aircraft_type from public.aircraft_types where manager order by aircraft_type),
    'roles', (select jsonb_object_agg(code,display_name) from public.roles),
    'accounts', coalesce((select jsonb_object_agg(id,account_name) from public.accounts
      where manager and actor->>'type'='jetorg' and status='active'),'{}'),
    'owners', coalesce((select jsonb_object_agg(id,aircraft_owner_name) from public.aircraft_owners
      where manager and actor->>'type'='account' and account_id=(actor->>'account')::uuid and status='active'),'{}')
  );
end;
$$;

-- Only expose registrations backed by a current rating. Existing trips retain their crew.
create or replace function private.schedule_crew(actor jsonb)
returns table (id uuid, name text, owner uuid, roles text[], aircraft uuid[])
language sql stable set search_path = '' as $$
  with members as (
    select u.id, coalesce(nullif(u.full_name,''),nullif(concat_ws(' ',u.first_name,u.last_name),''),'Crew member') as name,
      u.aircraft_owner_id as owner, array_agg(r.display_name order by r.code) as roles,
      case when bool_or(r.code='pilot') then array(
        select a.id from private.pilot_aircraft p join public.aircraft a on a.id=p.aircraft_id
        join private.pilot_type_ratings t on t.user_id=p.user_id and t.aircraft_type=a.aircraft_type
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
