-- JET-12. A technician's scope is independent of a pilot's type ratings and flight credit.
create table private.technician_aircraft (
  user_id uuid not null,
  role_code text not null default 'technician' check (role_code = 'technician'),
  aircraft_id uuid not null references public.aircraft(id) on delete cascade,
  primary key (user_id, aircraft_id),
  foreign key (user_id, role_code) references public.user_roles(user_id, role_code) on delete cascade
);
create index technician_aircraft_plane_idx on private.technician_aircraft(aircraft_id);

-- The assignment cannot follow a registration to a different tenant.
create function private.prune_technician_aircraft() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.technician_aircraft where aircraft_id = new.id;
  return new;
end;
$$;
create trigger prune_technician_aircraft after update of account_id on public.aircraft
  for each row when (old.account_id is distinct from new.account_id)
  execute function private.prune_technician_aircraft();

-- Directory managers read a single assignment set, or replace it using the profile revision.
-- Omitting planes is a read. An empty array explicitly revokes all assignments.
create function private.technician_assignments(member uuid, expected_revision uuid, planes uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor jsonb;
  target public.users;
  matched integer;
begin
  if planes is not null then perform pg_advisory_xact_lock(18261227); end if;
  actor := private.directory_access();
  if actor is null or actor->>'type' <> 'account' or actor->>'level' not in ('admin','superadmin')
    then raise insufficient_privilege; end if;
  select * into target from public.users u where u.id = member and u.user_type = 'account'
    and u.account_id = (actor->>'account')::uuid;
  if not found or not exists (select from public.user_roles where user_id=member and role_code='technician')
    or (actor->>'level' <> 'superadmin' and exists (
      select from public.user_roles where user_id=member and role_code='superadmin'))
    then raise insufficient_privilege; end if;

  if planes is not null then
    if target.revision is distinct from expected_revision then raise serialization_failure; end if;
    perform from public.aircraft where id=any(planes) and account_id=target.account_id
      order by id for share;
    get diagnostics matched = row_count;
    if matched <> cardinality(planes) then raise invalid_parameter_value; end if;
    delete from private.technician_aircraft where user_id=member and not (aircraft_id=any(planes));
    insert into private.technician_aircraft(user_id,aircraft_id)
      select member, unnest(planes) on conflict do nothing;
    update public.users set revision=gen_random_uuid() where id=member and revision=expected_revision
      returning revision into target.revision;
    if not found then raise serialization_failure; end if;
  end if;
  return jsonb_build_object('revision',target.revision,'aircraft',array(
    select a.id from private.technician_aircraft t join public.aircraft a on a.id=t.aircraft_id
    where t.user_id=member and a.account_id=target.account_id order by a.id));
end;
$$;

-- Do not use directory.level to infer maintenance authority. A Pilot may also be a manager.
create function private.maintenance_scope(member_id uuid default auth.uid())
returns table (plane uuid, tenant uuid, manager boolean, pilot boolean, technician boolean)
language sql stable set search_path = '' as $$
  with actor as materialized (
    select member_id as member, (s->>'account')::uuid as tenant,
      exists (select from public.user_roles where user_id=member_id
        and role_code in ('admin','superadmin')) as manager
    from private.directory_actor(member_id) s where s->>'type'='account'
      and (not exists (select from public.user_roles where user_id=member_id and role_code='dispatcher')
        or exists (select from public.user_roles where user_id=member_id and role_code='pilot'))
  )
  select a.id, u.tenant, u.manager, r.user_id is not null, t.user_id is not null
  from actor u join public.aircraft a on a.account_id=u.tenant
  left join private.pilot_aircraft p on p.user_id=u.member and p.aircraft_id=a.id
  left join private.pilot_type_ratings r on r.user_id=p.user_id and r.aircraft_type=a.aircraft_type
  left join private.technician_aircraft t on t.user_id=u.member and t.aircraft_id=a.id
  where u.manager or r.user_id is not null or t.user_id is not null
$$;

-- Preserve aircraft identity, even if its owner, registration or readings change later.
-- Actor identifiers are historical values and survive deletion of the Auth profile.
create unique index aircraft_account_identity on public.aircraft(account_id,id);
create table private.maintenance_entries (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null,
  aircraft_id uuid not null,
  prefix text not null check (btrim(prefix) <> ''),
  serial integer not null check (serial > 0),
  folio text generated always as
    (prefix || '-' || lpad(serial::text,greatest(5,length(serial::text)),'0')) stored,
  write_up date not null check (isfinite(write_up)),
  station text not null check (btrim(station) <> ''),
  reporter uuid not null,
  reporter_name text not null,
  request_id uuid not null,
  aircraft_snapshot jsonb not null check (jsonb_typeof(aircraft_snapshot)='object'),
  created_at timestamptz not null default now(),
  foreign key (account_id,aircraft_id) references public.aircraft(account_id,id) on delete restrict,
  unique (aircraft_id,prefix,serial),
  unique (aircraft_id,reporter,request_id)
);
create index maintenance_account_dates on private.maintenance_entries(account_id,aircraft_id,write_up desc,id);

-- Each action preserves its original position. A proposal is a new immutable version of
-- that action. Only an independent decision can change which version is effective.
create table private.maintenance_actions (
  id bigint generated always as identity primary key,
  entry_id uuid not null references private.maintenance_entries(id),
  kind text not null check (kind in ('report','watch','defer','corrective','resolve_dmi','release','void')),
  actor_id uuid not null,
  actor_name text not null,
  acting_role text not null check (acting_role in ('manager','pilot','technician')),
  check (kind='report' or (kind='void' and acting_role='manager')
    or (kind in ('watch','defer') and acting_role in ('pilot','technician'))
    or (kind in ('corrective','resolve_dmi','release') and acting_role='technician')),
  created_at timestamptz not null default now(),
  unique (entry_id,id)
);
create unique index maintenance_one_report on private.maintenance_actions(entry_id) where kind='report';

-- Store a captured stroke path rather than an arbitrary image URL or a blank image.
-- The signer and evidence must be verified by a trusted signing workflow before insertion.
create function private.maintenance_signed(evidence jsonb, signer uuid)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(evidence)='object' and evidence->>'signer'=signer::text
    and jsonb_typeof(evidence->'license')='string' and length(btrim(evidence->>'license'))>0
    and jsonb_typeof(evidence->'signed_at')='string' and length(btrim(evidence->>'signed_at'))>0
    and jsonb_typeof(evidence->'points')='array' and exists (
      select from jsonb_array_elements(case when jsonb_typeof(evidence->'points')='array'
        then evidence->'points' else '[]'::jsonb end) p
      where jsonb_typeof(p->'x')='number' and jsonb_typeof(p->'y')='number'
      having count(distinct (p->'x',p->'y'))>=2),false)
$$;

create table private.maintenance_versions (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  action_id bigint not null,
  base_action bigint not null,
  version integer not null check (version>0),
  detail text not null check (length(btrim(detail)) between 1 and 12000),
  -- Per-action fields include ATA, parts and tools, guidance and release details.
  fields jsonb not null default '{}' check (jsonb_typeof(fields)='object' and octet_length(fields::text)<=65536),
  category text check (category in ('A','B','C','D')),
  due_date date check (isfinite(due_date)),
  signature jsonb,
  inspector_signature jsonb,
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  reason text,
  decision text not null check (decision in ('original','pending','approved','rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  rejection text,
  foreign key (entry_id,action_id) references private.maintenance_actions(entry_id,id),
  check ((version=1 and decision='original' and reason is null)
    or (version>1 and decision<>'original' and nullif(btrim(reason),'') is not null)),
  check ((decision in ('original','pending') and reviewed_by is null and reviewed_at is null)
    or (decision in ('approved','rejected') and reviewed_by is not null
      and reviewed_by<>requested_by and reviewed_at is not null and reviewed_at>=requested_at)),
  check ((decision='rejected' and nullif(btrim(rejection),'') is not null)
    or (decision<>'rejected' and rejection is null))
);
create index maintenance_version_action on private.maintenance_versions(entry_id,action_id);
create unique index maintenance_effective_version on private.maintenance_versions(action_id,version desc)
  where decision in ('original','approved');
create unique index maintenance_one_pending on private.maintenance_versions(entry_id) where decision='pending';

create table private.maintenance_attachments (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references private.maintenance_versions(id),
  filename text not null check (length(btrim(filename)) between 1 and 240 and filename !~ '[[:cntrl:]/]'),
  mime text not null,
  content bytea not null check (octet_length(content) between 1 and 153600),
  check ((mime='image/jpeg' and substring(content from 1 for 3)=decode('ffd8ff','hex'))
    or (mime='image/png' and substring(content from 1 for 8)=decode('89504e47','hex')
      and substring(content from 5 for 4)=decode('0d0a1a0a','hex'))
    or (mime='application/pdf' and substring(content from 1 for 5)=decode('255044462d','hex')))
);
create index maintenance_attachments_version on private.maintenance_attachments(version_id);

-- One immutable outcome per delivery attempt. No sending is performed by this migration.
create table private.maintenance_deliveries (
  request_id uuid primary key,
  version_id uuid not null references private.maintenance_versions(id),
  kind text not null check (kind in ('repair','tracking')),
  vendor text,
  recipient text not null check (btrim(recipient)<>''),
  actor_id uuid not null,
  attempted_at timestamptz not null default now(),
  outcome text not null check (outcome in ('sent','failed'))
);
create index maintenance_deliveries_version on private.maintenance_deliveries(version_id);

create function private.guard_maintenance_version() returns trigger
language plpgsql set search_path = '' as $$
declare
  action private.maintenance_actions;
  prior private.maintenance_versions;
  latest bigint;
  plane_id uuid;
  signer uuid;
begin
  if tg_op='DELETE' then raise insufficient_privilege; end if;
  select aircraft_id into strict plane_id from private.maintenance_entries
    where id=new.entry_id for update;
  select * into strict action from private.maintenance_actions
    where entry_id=new.entry_id and id=new.action_id;
  select max(id) into latest from private.maintenance_actions where entry_id=new.entry_id;
  if tg_op='UPDATE' then
    if old.decision<>'pending' or new.decision not in ('approved','rejected')
      or (to_jsonb(new)-'{decision,reviewed_by,reviewed_at,rejection}'::text[])
        is distinct from (to_jsonb(old)-'{decision,reviewed_by,reviewed_at,rejection}'::text[])
      or auth.uid() is null or auth.uid()=old.requested_by
      or not exists (select from private.maintenance_scope() where plane=plane_id and manager)
      then raise insufficient_privilege; end if;
    new.reviewed_by:=auth.uid();
    new.reviewed_at:=clock_timestamp();
    if new.decision='rejected' then return new; end if;
    if latest<>old.base_action then raise serialization_failure; end if;
  else
    new.base_action:=latest;
    if new.decision not in ('original','pending') or new.requested_by is distinct from auth.uid()
      or not exists (select from private.maintenance_scope() where plane=plane_id)
      then raise insufficient_privilege; end if;
  end if;

  -- Even a fleet manager must have the acting role's own assignment to sign.
  if action.kind <> 'report' and not exists (
    select from private.maintenance_scope(action.actor_id) s where s.plane=plane_id
      and case action.acting_role when 'pilot' then s.pilot
        when 'technician' then s.technician else s.manager end
  ) then raise insufficient_privilege; end if;
  if new.decision='original' then
    if new.requested_by<>action.actor_id then raise insufficient_privilege; end if;
  else
    select * into prior from private.maintenance_versions
      where action_id=new.action_id and decision in ('original','approved') order by version desc limit 1;
    if not found or new.version<>prior.version+1 then raise serialization_failure; end if;
    if (prior.signature is not null and new.signature is null)
      or (prior.inspector_signature is not null and new.inspector_signature is null)
      or exists (select from private.maintenance_versions v
        where v.action_id=action.id and v.id<>new.id and (
          v.signature->'points'=new.signature->'points'
          or v.inspector_signature->'points'=new.inspector_signature->'points'))
      then raise check_violation; end if;
  end if;

  if (action.kind='defer' and (new.category is null or new.due_date is null))
    or (action.kind<>'defer' and (new.category is not null or new.due_date is not null))
    then raise check_violation; end if;
  if (action.kind in ('corrective','resolve_dmi','release') or new.signature is not null)
    and not private.maintenance_signed(new.signature,action.actor_id) then raise check_violation; end if;
  if new.inspector_signature is not null or new.fields->>'inspector_required'='true' then
    signer:=(new.inspector_signature->>'signer')::uuid;
    if signer is null or signer=action.actor_id or not private.maintenance_signed(new.inspector_signature,signer)
      then raise check_violation; end if;
  end if;
  return new;
end;
$$;
create trigger guard_maintenance_version before insert or update or delete on private.maintenance_versions
  for each row execute function private.guard_maintenance_version();

create function private.keep_maintenance_evidence() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Maintenance history is append-only' using errcode='42501';
end;
$$;
create trigger keep_maintenance_entries before update or delete on private.maintenance_entries
  for each row execute function private.keep_maintenance_evidence();
create trigger keep_maintenance_actions before update or delete on private.maintenance_actions
  for each row execute function private.keep_maintenance_evidence();
create trigger keep_maintenance_attachments before update or delete on private.maintenance_attachments
  for each row execute function private.keep_maintenance_evidence();
create trigger keep_maintenance_deliveries before update or delete on private.maintenance_deliveries
  for each row execute function private.keep_maintenance_evidence();

create view private.maintenance_current with (security_invoker=true) as
  select a.entry_id,a.id as action_id,a.kind,a.actor_id,a.actor_name,a.created_at,
    v.id as version_id,v.version,v.detail,v.fields,v.category,v.due_date
  from private.maintenance_actions a
  cross join lateral (
    select * from private.maintenance_versions v where v.action_id=a.id
      and v.decision in ('original','approved') order by v.version desc limit 1
  ) v;

-- Report data only. There is no client-controlled author, status, folio, signature or snapshot.
create function private.report_maintenance(plane_id uuid, request_key uuid, reported_on date,
  station_code text, discrepancy text, ata_chapter text, ata_section text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a public.aircraft;
  model public.aircraft_types;
  entry uuid;
  action bigint;
  author text;
  next_serial integer;
  snapshot jsonb;
  ata jsonb := jsonb_strip_nulls(jsonb_build_object('chapter',ata_chapter,'section',ata_section));
begin
  if not exists (select from private.maintenance_scope() where plane=plane_id)
    then raise insufficient_privilege; end if;
  select * into strict a from public.aircraft where id=plane_id for update;
  if not exists (select from private.maintenance_scope() where plane=a.id and tenant=a.account_id)
    then raise insufficient_privilege; end if;
  if request_key is null or reported_on is null or not isfinite(reported_on)
    or reported_on>(now() at time zone 'UTC')::date
    or coalesce(length(btrim(station_code)),0) not between 1 and 120
    or coalesce(length(btrim(discrepancy)),0) not between 1 and 12000
    or (ata_chapter is not null and ata_chapter !~ '^[0-9]{2}$')
    or (ata_section is not null and (ata_chapter is null or ata_section !~ '^[0-9]{2}$'))
    then raise invalid_parameter_value; end if;

  select id into entry from private.maintenance_entries
    where aircraft_id=a.id and reporter=auth.uid() and request_id=request_key;
  if found then
    if not exists (
      select from private.maintenance_entries e join private.maintenance_actions m on m.entry_id=e.id
      join private.maintenance_versions v on v.action_id=m.id and v.version=1
      where e.id=entry and m.kind='report' and e.write_up=reported_on and e.station=btrim(station_code)
        and v.detail=btrim(discrepancy) and v.fields=ata
    ) then raise invalid_parameter_value; end if;
    return entry;
  end if;
  if not a.uses_aircraft_logbook or a.status<>'active' then raise insufficient_privilege; end if;
  select * into strict model from public.aircraft_types where aircraft_type=a.aircraft_type;
  select coalesce(nullif(full_name,''),nullif(concat_ws(' ',first_name,last_name),''),'Account user')
    into strict author from public.users where id=auth.uid();
  snapshot:=jsonb_build_object('registration',a.registration,'type',a.aircraft_type,
    'serial',a.serial_number,'owner',a.owner_name,'fuel',a.fuel_on_board,'unit',a.fuel_unit,
    'airframe',a.airframe_total_seconds,'landings',a.airframe_landings,
    'engines',array(select jsonb_build_object('position',n,
      'seconds',to_jsonb(a)->('engine_'||n||'_total_seconds'),
      'cycles',to_jsonb(a)->('engine_'||n||'_cycles'))
      from generate_series(1,model.engine_count) n order by n),
    'apu',case when model.apu<>'N' then jsonb_build_object('seconds',a.apu_total_seconds,'cycles',a.apu_cycles) end);
  -- Web stores the first unused serial. An import may already have issued a higher folio.
  select greatest(a.maintenance_logbook_starting_number,max(serial)+1) into next_serial
    from private.maintenance_entries where aircraft_id=a.id and prefix=a.maintenance_logbook_prefix;
  insert into private.maintenance_entries(account_id,aircraft_id,prefix,serial,write_up,station,
    reporter,reporter_name,request_id,aircraft_snapshot)
  values(a.account_id,a.id,a.maintenance_logbook_prefix,next_serial,reported_on,btrim(station_code),
    auth.uid(),author,request_key,snapshot) returning id into entry;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    select entry,'report',auth.uid(),author,
      case when manager then 'manager' when technician then 'technician' else 'pilot' end
    from private.maintenance_scope() where plane=a.id returning id into strict action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,fields,requested_by,decision)
    values(entry,action,1,btrim(discrepancy),ata,auth.uid(),'original');
  update public.aircraft set maintenance_logbook_starting_number=next_serial+1 where id=a.id;
  return entry;
end;
$$;

-- One row per visible report. Folding only effective actions keeps proposals out of
-- summaries. Resolution ends the relevant obligation without removing its evidence.
create function private.maintenance_logbooks(plane_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with scope as materialized (
    select * from private.maintenance_scope() where plane_id is null or plane=plane_id
  ), visible as (
    select e.*,s.manager,s.pilot,s.technician from scope s
    join private.maintenance_entries e on e.aircraft_id=s.plane and e.account_id=s.tenant
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'aircraft',e.aircraft_id,'folio',e.folio,'date',e.write_up,'station',e.station,
    'reporter',e.reporter_name,'snapshot',e.aircraft_snapshot,'detail',r.detail,'ata',r.fields,
    'manager',e.manager,'pilot',e.pilot,'technician',e.technician,
    'status',case when f.voided then 'Voided' when f.closed then 'Closed' else 'Open' end,
    'mwi',not f.voided and coalesce(f.watch>coalesce(f.corrected,0),false),
    'dmi',not f.voided and coalesce(f.deferred>coalesce(f.resolved,0),false),
    'due',case when not f.voided and f.deferred>coalesce(f.resolved,0) then f.deadline end
  ) order by e.write_up desc,e.created_at desc,e.id),'[]'::jsonb)
  from visible e join private.maintenance_current r on r.entry_id=e.id and r.kind='report'
  cross join lateral (
    select bool_or(kind='void') voided, bool_or(kind in ('defer','corrective')) closed,
      max(action_id) filter (where kind='watch') watch,
      max(action_id) filter (where kind='corrective') corrected,
      max(action_id) filter (where kind='defer') deferred,
      max(action_id) filter (where kind='resolve_dmi') resolved,
      (array_agg(due_date order by action_id desc) filter (where kind='defer'))[1] deadline
    from private.maintenance_current where entry_id=e.id
  ) f
$$;

alter table private.technician_aircraft enable row level security;
alter table private.maintenance_entries enable row level security;
alter table private.maintenance_actions enable row level security;
alter table private.maintenance_versions enable row level security;
alter table private.maintenance_attachments enable row level security;
alter table private.maintenance_deliveries enable row level security;
revoke all on private.technician_aircraft, private.maintenance_entries, private.maintenance_actions,
  private.maintenance_versions, private.maintenance_attachments, private.maintenance_deliveries,
  private.maintenance_current from public,anon,authenticated,service_role;
revoke all on sequence private.maintenance_actions_id_seq from public,anon,authenticated,service_role;

create function public.technician_assignments(member uuid, expected_revision uuid default null,
  planes uuid[] default null) returns jsonb language sql security invoker set search_path = '' as $$
  select private.technician_assignments(member,expected_revision,planes)
$$;
create function public.report_maintenance(plane_id uuid, request_key uuid, reported_on date,
  station_code text, discrepancy text, ata_chapter text default null, ata_section text default null)
returns uuid language sql security invoker set search_path = '' as $$
  select private.report_maintenance(plane_id,request_key,reported_on,station_code,discrepancy,ata_chapter,ata_section)
$$;
create function public.maintenance_logbooks(plane_id uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_logbooks(plane_id)
$$;
revoke all on function private.prune_technician_aircraft(), private.maintenance_scope(uuid),
  private.maintenance_signed(jsonb,uuid), private.guard_maintenance_version(), private.keep_maintenance_evidence(),
  private.technician_assignments(uuid,uuid,uuid[]), public.technician_assignments(uuid,uuid,uuid[]),
  private.report_maintenance(uuid,uuid,date,text,text,text,text), public.report_maintenance(uuid,uuid,date,text,text,text,text),
  private.maintenance_logbooks(uuid), public.maintenance_logbooks(uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.technician_assignments(uuid,uuid,uuid[]), public.technician_assignments(uuid,uuid,uuid[]),
  private.report_maintenance(uuid,uuid,date,text,text,text,text), public.report_maintenance(uuid,uuid,date,text,text,text,text),
  private.maintenance_logbooks(uuid), public.maintenance_logbooks(uuid)
  to authenticated;
