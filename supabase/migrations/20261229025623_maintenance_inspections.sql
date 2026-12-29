-- JET-12. Inspection authority is a subset of the technician's live assignments.
create table private.inspector_aircraft (
  user_id uuid not null,
  aircraft_id uuid not null,
  primary key(user_id,aircraft_id),
  foreign key(user_id,aircraft_id) references private.technician_aircraft(user_id,aircraft_id) on delete cascade
);
create index inspector_aircraft_plane on private.inspector_aircraft(aircraft_id);
create table private.inspection_rules (
  account_id uuid not null references public.accounts(id) on delete cascade,
  operation text not null check (operation in ('corrective','watch','resolve_watch')),
  required boolean not null,
  licenses text[] not null check (licenses <@ array['A&P','Avionics']),
  primary key(account_id,operation)
);
alter table private.inspector_aircraft enable row level security;
alter table private.inspection_rules enable row level security;
revoke all on private.inspector_aircraft,private.inspection_rules from public,anon,authenticated,service_role;

create or replace function private.set_directory_aircraft(actor_id uuid, member uuid, d jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  tenant uuid;
  kind text;
  planes uuid[];
begin
  perform private.set_pilot_aircraft(member,d);
  if d ? 'inspectorAircraft' and (not (d ? 'technicianAircraft') or member is null
    or (private.directory_actor(actor_id)->>'level') is distinct from 'superadmin')
    then raise insufficient_privilege; end if;
  -- Older clients and managers outside Account omit this field. Only an
  -- explicit empty list or removing the role clears technical assignments.
  if not (d ? 'technicianAircraft') then return; end if;
  if member is null then
    tenant := (d->>'account')::uuid;
    kind := d->>'type';
  else
    select account_id,user_type into strict tenant,kind from public.users where id=member;
  end if;
  if kind is distinct from 'account' or not (d->'codes' ? 'technician')
    or not exists (select from public.users where id=actor_id and user_type='account' and account_id=tenant)
    then raise insufficient_privilege; end if;
  begin
    if jsonb_typeof(d->'technicianAircraft') <> 'array' then raise invalid_parameter_value; end if;
    planes := array(select jsonb_array_elements_text(d->'technicianAircraft')::uuid);
    perform private.replace_technician_aircraft(member,tenant,planes);
    if d ? 'inspectorAircraft' then
      if jsonb_typeof(d->'inspectorAircraft') is distinct from 'array' then raise invalid_parameter_value; end if;
      planes:=array(select jsonb_array_elements_text(d->'inspectorAircraft')::uuid);
      if cardinality(planes)<>(select count(*) from private.technician_aircraft
        where user_id=member and aircraft_id=any(planes)) then raise invalid_parameter_value; end if;
      delete from private.inspector_aircraft where user_id=member and not (aircraft_id=any(planes));
      insert into private.inspector_aircraft select member,unnest(planes) on conflict do nothing;
    end if;
  exception when invalid_parameter_value or invalid_text_representation then
    raise exception 'Invalid technician aircraft' using errcode='J1802';
  end;
end;
$$;

create or replace function private.user_directory()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor jsonb := private.directory_access();
  manager boolean := actor->>'level' in ('admin','superadmin');
  technical boolean := manager and actor->>'type'='account';
begin
  if actor is null or actor->>'level' = 'denied' then
    raise insufficient_privilege;
  end if;
  return jsonb_build_object(
    'canAssignTechnicianAircraft', technical,
    'canAssignInspector', technical and actor->>'level'='superadmin',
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
        'inspectorAircraft', array(select i.aircraft_id from private.inspector_aircraft i
          where technical and actor->>'level'='superadmin' and i.user_id=u.id order by i.aircraft_id),
        'technicianAircraft', array(
          select t.aircraft_id from private.technician_aircraft t join public.aircraft plane on plane.id=t.aircraft_id
          where technical and u.user_type='account' and t.user_id=u.id and plane.account_id=u.account_id
            and (actor->>'level'='superadmin' or not exists (
              select from public.user_roles where user_id=u.id and role_code='superadmin'))
          order by t.aircraft_id),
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

-- Share a revision and a history snapshot across technician permissions,
-- inspector license types and mandatory inspection requirements.
create or replace function private.signoff_policy_rows(tenant uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(item order by item->>'scope',item->>'type',item->>'operation'),'[]') from (
    select jsonb_build_object('type',license_type,'operation',operation) item
      from private.maintenance_signoff_policy where account_id=tenant
    union all
    select jsonb_build_object('scope','inspector','type',t,'operation',operation)
      from private.inspection_rules cross join lateral unnest(licenses) t where account_id=tenant
    union all
    select jsonb_build_object('scope','required','operation',operation)
      from private.inspection_rules where account_id=tenant and required
  ) rows
$$;

create or replace function private.save_maintenance_signoff_settings(expected_account uuid, expected_revision integer, selections jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  tenant_id uuid;
  extended boolean:=selections ? 'permissions' and jsonb_typeof(selections)='object';
  latest integer;
  prior jsonb;
  updated jsonb;
begin
  select tenant into tenant_id from private.signoff_settings_access() where editable;
  if tenant_id is null or tenant_id is distinct from expected_account then raise insufficient_privilege; end if;

  -- Older clients can only update the technician matrix.
  if extended then selections:=selections->'permissions'; end if;
  if jsonb_typeof(selections) is distinct from 'array' or jsonb_array_length(selections)>15 then
    raise invalid_parameter_value;
  end if;
  if exists (
    select from jsonb_array_elements(selections) item
    where (item->>'operation' in ('corrective','watch','resolve_watch') and (
      (item->>'type' in ('A&P','Avionics') and
        (item=jsonb_build_object('type',item->>'type','operation',item->>'operation')
        or (extended and item=jsonb_build_object('scope','inspector','type',item->>'type','operation',item->>'operation'))))
      or (extended and item=jsonb_build_object('scope','required','operation',item->>'operation'))
    )) is not true
  ) or (select count(distinct item) from jsonb_array_elements(selections) item) <> jsonb_array_length(selections)
    then raise invalid_parameter_value; end if;

  -- Serialize even the first edit, when there are no policy or history rows to lock.
  perform from public.accounts where id=tenant_id for no key update;
  if not exists (select from private.signoff_settings_access() where tenant=tenant_id and editable)
    then raise insufficient_privilege; end if;
  select coalesce(max(revision),0) into latest from private.maintenance_signoff_history where account_id=tenant_id;
  if expected_revision is distinct from latest then raise serialization_failure; end if;
  prior:=private.signoff_policy_rows(tenant_id);

  if extended then
    delete from private.inspection_rules where account_id=tenant_id;
    insert into private.inspection_rules(account_id,operation,required,licenses)
      select tenant_id,item->>'operation',bool_or(item->>'scope'='required'),
        coalesce(array_agg(item->>'type' order by item->>'type') filter(where item->>'scope'='inspector'),'{}')
      from jsonb_array_elements(selections) item where item ? 'scope' group by item->>'operation';
    select coalesce(jsonb_agg(item),'[]') into selections from jsonb_array_elements(selections) item
      where not (item ? 'scope');
  end if;
  delete from private.maintenance_signoff_policy p
    where p.account_id=tenant_id and p.license_type in ('A&P','Avionics')
      and not exists (select from jsonb_array_elements(selections) item
        where item->>'type'=p.license_type and item->>'operation'=p.operation);
  insert into private.maintenance_signoff_policy(account_id,operation,license_type)
    select tenant_id,item->>'operation',item->>'type' from jsonb_array_elements(selections) item
    on conflict do nothing;

  updated:=private.signoff_policy_rows(tenant_id);
  if prior is distinct from updated then
    insert into private.maintenance_signoff_history(account_id,revision,actor_id,actor_name,previous,current_policy)
      values(tenant_id,latest+1,auth.uid(),private.maintenance_name(auth.uid()),prior,updated);
  end if;
  return private.maintenance_signoff_settings(null);
end;
$$;

-- Requests are separate from effective actions. Pending or returned work
-- cannot close the entry, change MWI or appear as an approved signature.
create table private.maintenance_inspections (
  id uuid primary key,
  entry_id uuid not null references private.maintenance_entries(id),
  versions uuid[] not null,
  operation text not null check (operation in ('corrective','watch','resolve_watch')),
  technician uuid not null,
  inspector uuid not null check (inspector<>technician),
  inspector_name text not null,
  signature jsonb not null,
  executed_on date not null,
  detail text not null,
  requested_at timestamptz not null default clock_timestamp(),
  decision text not null default 'pending' check (decision in ('pending','returned','approved')),
  decided_at timestamptz,
  reason text,
  check ((decision='pending')=(decided_at is null)),
  check ((decision='returned')=(reason is not null))
);
create unique index one_open_inspection on private.maintenance_inspections(entry_id) where decision='pending';
create index inspection_history on private.maintenance_inspections(entry_id,requested_at desc,id desc);
create index inspection_technician on private.maintenance_inspections(technician);
create table private.inspection_files (
  like private.maintenance_attachments including defaults including constraints,
  primary key(id),
  foreign key(version_id) references private.maintenance_inspections(id)
);
create index inspection_files_request on private.inspection_files(version_id);
alter table private.maintenance_inspections enable row level security;
alter table private.inspection_files enable row level security;
revoke all on private.maintenance_inspections,private.inspection_files from public,anon,authenticated,service_role;
create trigger keep_inspection_files before update or delete on private.inspection_files
  for each row execute function private.keep_maintenance_evidence();

-- The signer, assignment, text and files are frozen even when a request is returned.
create function private.guard_inspection_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op='DELETE' or old.decision<>'pending' or new.decision not in ('approved','returned')
    or old.inspector is distinct from auth.uid()
    or (to_jsonb(new)-'{decision,decided_at,reason}'::text[])
      is distinct from (to_jsonb(old)-'{decision,decided_at,reason}'::text[])
    then raise insufficient_privilege; end if;
  return new;
end;
$$;
revoke all on function private.guard_inspection_request() from public,anon,authenticated,service_role;
create trigger guard_inspection_request before update or delete on private.maintenance_inspections
  for each row execute function private.guard_inspection_request();

create function private.last_inspection(report_id uuid)
returns private.maintenance_inspections language sql stable set search_path = '' as $$
  select i from private.maintenance_inspections i where i.entry_id=report_id
    order by i.requested_at desc,i.id desc limit 1
$$;

create function private.inspector_licenses(plane_id uuid, op text, member uuid default null)
returns table (person uuid, credential private.crew_records)
language sql stable set search_path = '' as $$
  select i.user_id,r from private.inspector_aircraft i
    join private.crew_records r on r.member=i.user_id and r.kind='license'
    join private.maintenance_scope(i.user_id) s on s.plane=i.aircraft_id and s.technician
    join private.inspection_rules p on p.account_id=s.tenant and p.operation=op
      and r.details->>'licenseType'=any(p.licenses)
  where i.aircraft_id=plane_id and (inspector_licenses.member is null or i.user_id=inspector_licenses.member)
    and r.issued<=(now() at time zone 'UTC')::date
    and (r.expires is null or r.expires>=(now() at time zone 'UTC')::date)
    and nullif(btrim(r.details->>'number'),'') is not null and nullif(btrim(r.details->>'authority'),'') is not null
$$;

create or replace function private.validate_maintenance_strokes(actor uuid, strokes jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  path jsonb;
begin
  if jsonb_typeof(strokes) is distinct from 'array' then raise invalid_parameter_value; end if;
  if jsonb_array_length(strokes) not between 3 and 2000 or octet_length(strokes::text)>100000
    or exists (select from jsonb_array_elements(strokes) p where jsonb_typeof(p)<>'object'
      or jsonb_typeof(p->'x') is distinct from 'number' or jsonb_typeof(p->'y') is distinct from 'number'
      or (p->>'x')::numeric not between 0 and 600 or (p->>'y')::numeric not between 0 and 160
      or mod((p->>'x')::numeric,1)<>0 or mod((p->>'y')::numeric,1)<>0
      or p-'x'-'y'-'start'<>'{}' or (p?'start' and p->'start'<>'true'))
    or not exists (select from jsonb_array_elements(strokes) p where not (p?'start')
      having count(distinct (p->'x',p->'y'))>=2)
    or not exists (select from jsonb_array_elements(strokes) p having count(distinct (p->'x',p->'y'))>=3)
    or (select coalesce(sum(sqrt(((p->>'x')::numeric-(prev->>'x')::numeric)^2+
                                ((p->>'y')::numeric-(prev->>'y')::numeric)^2)),0)
        from (select p,lag(p) over(order by i) prev from jsonb_array_elements(strokes) with ordinality t(p,i)) segments
        where not (p?'start'))<10
    then raise invalid_parameter_value; end if;
  path:=private.maintenance_path(strokes);
  -- Serialize reuse checks by signer across concurrent requests on different entries.
  perform from public.users where id=actor for update;
  if exists(select from private.maintenance_inspections i where i.technician=actor
      and private.maintenance_path(i.signature->'points')=path) then
    raise exception 'Reused signature' using errcode='J1202';
  end if;
  if exists (select from private.maintenance_versions v where
    (v.signature->>'signer'=actor::text and private.maintenance_path(v.signature->'points')=path)
    or (v.inspector_signature->>'signer'=actor::text and private.maintenance_path(v.inspector_signature->'points')=path))
    then raise exception 'Draw a new signature' using errcode='J1202'; end if;
end;
$$;

create or replace function private.maintenance_editable(report_id uuid, reporter_id uuid, is_manager boolean)
returns boolean language sql stable set search_path = '' as $$
  select not exists(select from private.maintenance_inspections where entry_id=report_id)
    and (is_manager or reporter_id=auth.uid())
    and not exists (
      select from private.maintenance_actions a
      left join private.maintenance_versions v on v.action_id=a.id
      where a.entry_id=report_id and (
        a.kind in ('defer','corrective','resolve_dmi','release','void') or v.decision='pending'
        or (v.decision<>'rejected' and (v.signature is not null or v.inspector_signature is not null))
      )
    )
$$;

create or replace function private.guard_maintenance_version() returns trigger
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
  -- The only extra mutation allowed is the original inspector signing the frozen proposal once.
  if tg_op='UPDATE' and old.correction_base is not null and new.decision='pending' then
    if old.decision<>'pending' or old.inspector_signature is not null or new.inspector_signature is null
      or (to_jsonb(new)-'inspector_signature') is distinct from (to_jsonb(old)-'inspector_signature')
      or not private.correction_current(old) then raise serialization_failure; end if;
  elsif tg_op='UPDATE' then
    if old.decision<>'pending' or new.decision not in ('approved','rejected')
      or (to_jsonb(new)-'{decision,reviewed_by,reviewed_at,rejection}'::text[])
        is distinct from (to_jsonb(old)-'{decision,reviewed_by,reviewed_at,rejection}'::text[])
      or auth.uid() is null or auth.uid()=old.requested_by
      or not exists (select from private.maintenance_scope() where plane=plane_id and manager)
      then raise insufficient_privilege; end if;
    if old.correction_base is not null then
      if auth.uid()::text=(select inspector_signature->>'signer' from private.maintenance_versions where id=old.correction_base)
        then raise insufficient_privilege; end if;
      new.reviewer_name:=private.maintenance_name(auth.uid());
    end if;
    new.reviewed_by:=auth.uid();
    new.reviewed_at:=clock_timestamp();
    if new.decision='rejected' then return new; end if;
    if latest<>old.base_action then raise serialization_failure; end if;
  else
    new.base_action:=latest;
    if new.decision not in ('original','edited','pending') or (new.requested_by is distinct from auth.uid()
      and not exists (select from private.maintenance_inspections i where i.id=new.id and i.entry_id=new.entry_id
        and i.technician=new.requested_by and i.inspector=auth.uid() and i.decision='approved'
        and new.decision='original' and new.signature=i.signature and new.detail=i.detail
        and new.fields->>'signoff'=i.operation and new.inspector_signature->>'signer'=i.inspector::text))
      or not exists (select from private.maintenance_scope() where plane=plane_id)
      then raise insufficient_privilege; end if;
  end if;

  if new.decision='pending' and exists(select from private.maintenance_inspections
    where entry_id=new.entry_id and decision='pending') then raise serialization_failure; end if;

  if new.decision='edited' and (action.kind<>'report' or not exists (
    select from private.maintenance_entries e
    join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
    where e.id=new.entry_id and private.maintenance_editable(e.id,e.reporter,s.manager)
  )) then raise insufficient_privilege; end if;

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
      where action_id=new.action_id and decision in ('original','edited','approved') order by version desc limit 1;
    if not found or new.version<>prior.version+1 then raise serialization_failure; end if;
    if new.correction_base is not null then
      if prior.id<>new.correction_base or action.kind in ('report','void') or prior.signature is null
        or new.requested_by<>action.actor_id or new.detail=prior.detail
        or new.fields<>prior.fields or new.category is distinct from prior.category
        or new.due_date is distinct from prior.due_date
        or new.signature->>'proposal' is distinct from new.id::text
        or (prior.inspector_signature is null and new.inspector_signature is not null)
        then raise check_violation; end if;
      if new.fields ? 'inspectionId' and not exists (
        select from private.maintenance_signoff_policy p join private.maintenance_entries e on e.account_id=p.account_id
        where e.id=new.entry_id and p.operation=new.fields->>'signoff'
          and p.license_type=new.signature#>>'{credential,type}') then raise insufficient_privilege; end if;
      if new.signature->'credential' is distinct from
        private.correction_license(plane_id,action.actor_id,action.acting_role,prior.signature)
        then raise insufficient_privilege; end if;
      if new.inspector_signature is not null then
        signer:=(prior.inspector_signature->>'signer')::uuid;
        if auth.uid() is distinct from signer and new.decision='pending' then raise insufficient_privilege; end if;
        if new.fields ? 'inspectionId' and not exists (
          select from private.inspector_licenses(plane_id,new.fields->>'signoff',signer) l
          where (l.credential).id=(new.inspector_signature#>>'{credential,record}')::uuid)
          then raise insufficient_privilege; end if;
        if new.inspector_signature->>'signer' is distinct from signer::text
          or new.inspector_signature->>'proposal' is distinct from new.id::text
          or new.inspector_signature->'credential' is distinct from
            private.correction_license(plane_id,signer,'technician',prior.inspector_signature)
          or private.maintenance_path(new.signature->'points')=private.maintenance_path(new.inspector_signature->'points')
          then raise insufficient_privilege; end if;
      end if;
    end if;
    if (prior.signature is not null and new.signature is null)
      or (prior.inspector_signature is not null and new.inspector_signature is null
        and not (new.decision='pending' and new.correction_base is not null))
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
  if new.inspector_signature is not null or (new.fields->>'inspector_required'='true'
      and not (new.decision='pending' and new.correction_base is not null)) then
    signer:=(new.inspector_signature->>'signer')::uuid;
    if signer is null or signer=action.actor_id or not private.maintenance_signed(new.inspector_signature,signer)
      then raise check_violation; end if;
  end if;
  return new;
end;
$$;

create or replace function private.maintenance_logbooks(plane_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with scope as materialized (
    select * from private.maintenance_scope() where plane_id is null or plane=plane_id
  ), visible as (
    select e.*,s.manager,s.pilot,s.technician from scope s
    join private.maintenance_entries e on e.aircraft_id=s.plane and e.account_id=s.tenant
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'aircraft',e.aircraft_id,'folio',e.folio,'date',e.write_up,'station',coalesce(r.report_station,e.station),
    'revision',r.version_id,'version',r.version,
    'signed',exists(select from private.maintenance_current c
      join private.maintenance_versions v on v.id=c.version_id
      where c.entry_id=e.id and c.kind not in ('report','void') and v.signature is not null),
    'correction',(select case when b.inspector_signature is not null and p.inspector_signature is null
        then 'Awaiting inspector' else 'Pending review' end
      from private.maintenance_versions p join private.maintenance_versions b on b.id=p.correction_base
      where p.entry_id=e.id and p.decision='pending'),
    'inspection',case i.decision when 'pending' then 'Awaiting inspection' when 'returned' then 'Returned' end,
    'hasInspections',i.id is not null,
    'canInspect',coalesce(i.decision='pending' and i.inspector=auth.uid() and e.technician and exists(
      select from private.inspector_aircraft where user_id=auth.uid() and aircraft_id=e.aircraft_id),false),
    'canSignoff',e.technician and not f.closed and not f.voided and i.decision is distinct from 'pending'
      and (i.decision is distinct from 'returned' or i.technician=auth.uid()),
    'canEdit',private.maintenance_editable(e.id,e.reporter,e.manager),
    'reporter',e.reporter_name,'snapshot',e.aircraft_snapshot,'detail',r.detail,'ata',r.fields,
    'attachments',private.maintenance_file_metadata(r.version_id),
    'manager',e.manager,'pilot',e.pilot,'technician',e.technician,
    'status',case when f.voided then 'Voided' when f.closed then 'Closed' else 'Open' end,
    'mwi',not f.voided and coalesce(f.watch>coalesce(f.corrected,0),false),
    'dmi',not f.voided and coalesce(f.deferred>coalesce(f.resolved,0),false),
    'due',case when not f.voided and f.deferred>coalesce(f.resolved,0) then f.deadline end
  ) order by e.write_up desc,e.created_at desc,e.id),'[]'::jsonb)
  from visible e join private.maintenance_current r on r.entry_id=e.id and r.kind='report'
  left join lateral private.last_inspection(e.id) i on true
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

create or replace function private.maintenance_corrections(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with scope as (
    select e.id,e.aircraft_id,s.manager,
      (select max(id) from private.maintenance_actions where entry_id=e.id) as latest,
      exists(select from private.maintenance_actions where entry_id=e.id and kind='void') as voided,
      (exists(select from private.maintenance_versions where entry_id=e.id and decision='pending')
        or exists(select from private.maintenance_inspections where entry_id=e.id and decision='pending')) as busy
    from private.maintenance_entries e join private.maintenance_scope() s
      on s.plane=e.aircraft_id and s.tenant=e.account_id where e.id=report_id
  )
  select jsonb_build_object('latest',s.latest::text,'actions',(
    select jsonb_agg(jsonb_build_object('id',v.id,'version',v.version,'kind',a.kind,
      'executionDate',v.fields->>'executionDate','signoff',v.fields->>'signoff',
      'attachments',private.maintenance_file_metadata(v.id),
      'actor',a.actor_name,'detail',v.detail,'signedAt',v.signature->>'signed_at',
      'inspector',v.inspector_signature is not null,'inspectorName',v.inspector_signature->>'name',
      'inspectedAt',v.inspector_signature->>'signed_at','canRequest',not s.busy and not s.voided
        and a.actor_id=auth.uid() and private.correction_license(s.aircraft_id,a.actor_id,a.acting_role,v.signature) is not null,
      'ownAction',a.actor_id=auth.uid() and not s.busy and not s.voided,
      'history',coalesce((
        select jsonb_agg(jsonb_build_object('id',p.id,'version',p.version,'decision',p.decision,
          'before',b.detail,'after',p.detail,'reason',p.reason,'requestedAt',p.requested_at,'requester',p.editor_name,
          'reviewedAt',p.reviewed_at,'reviewer',p.reviewer_name,'rejection',p.rejection,
          'signedAt',p.signature->>'signed_at','inspector',p.inspector_signature->>'name',
          'inspectedAt',p.inspector_signature->>'signed_at','needsInspector',b.inspector_signature is not null and p.inspector_signature is null,
          'stale',p.decision='pending' and not private.correction_current(p),
          'canInspect',p.decision='pending' and p.inspector_signature is null
            and b.inspector_signature->>'signer'=auth.uid()::text and private.correction_current(p)
            and private.correction_license(s.aircraft_id,auth.uid(),'technician',b.inspector_signature) is not null
            and (not (b.fields ? 'inspectionId') or exists (
              select from private.inspector_licenses(s.aircraft_id,b.fields->>'signoff',auth.uid()) l
              where (l.credential).id=(b.inspector_signature#>>'{credential,record}')::uuid)),
          'canReview',p.decision='pending' and s.manager and auth.uid()<>p.requested_by
            and b.inspector_signature->>'signer' is distinct from auth.uid()::text
        ) order by p.requested_at desc,p.id)
        from private.maintenance_versions p join private.maintenance_versions b on b.id=p.correction_base
        where p.action_id=a.id and (p.decision='approved' or s.manager or auth.uid()=p.requested_by
          or b.inspector_signature->>'signer'=auth.uid()::text)
      ),'[]'::jsonb)
    ) order by a.id desc) from private.maintenance_current c
      join private.maintenance_actions a on a.id=c.action_id
      join private.maintenance_versions v on v.id=c.version_id
      where c.entry_id=s.id and a.kind not in ('report','void') and v.signature is not null
  )) from scope s
$$;

create or replace function private.maintenance_attachment(file_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name',f.filename,'mime',f.mime,'data',encode(f.content,'base64'))
    from private.maintenance_attachments f
    join private.maintenance_versions v on v.id=f.version_id and v.decision in ('original','edited','approved')
    join private.maintenance_actions a on a.id=v.action_id and
      (a.kind='report' or (a.kind in ('watch','corrective') and v.signature is not null))
    join private.maintenance_entries e on e.id=a.entry_id
    join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
    where f.id=file_id
  union all
  select jsonb_build_object('name',f.filename,'mime',f.mime,'data',encode(f.content,'base64'))
    from private.inspection_files f join private.maintenance_inspections i on i.id=f.version_id
    join private.maintenance_entries e on e.id=i.entry_id
    join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
    where f.id=file_id and (s.manager or (s.technician and (auth.uid()=i.technician
      or (auth.uid()=i.inspector and exists (select from private.inspector_aircraft
        where user_id=auth.uid() and aircraft_id=e.aircraft_id)))))
$$;

create or replace function private.maintenance_signoff_options(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('technician',private.maintenance_name(auth.uid()),
    'versions',case when i.decision='returned' then array_append(c.versions,i.id) else c.versions end,
    'returned',case when i.decision='returned' then jsonb_build_object('operation',i.operation,
      'detail',i.detail,'date',i.executed_on,'reason',i.reason) end,
    'required',array(select operation from private.inspection_rules where account_id=c.tenant and required),
    'inspectors',coalesce((select jsonb_agg(jsonb_build_object('id',x.person,
      'name',private.maintenance_name(x.person),'operation',x.operation) order by private.maintenance_name(x.person),x.person)
      from (select distinct l.person,r.operation from private.inspection_rules r
        cross join lateral private.inspector_licenses(e.aircraft_id,r.operation) l
        where r.account_id=c.tenant and l.person<>auth.uid()) x),'[]'),'earliest',c.earliest,'watches',c.watches,
    'choices',coalesce((
      select jsonb_agg(jsonb_build_object('operation',p.operation,'type',p.license_type,
        'id',r.id,'revision',r.revision,'number',r.details->>'number','authority',r.details->>'authority',
        'issued',r.issued,'expires',r.expires) order by p.operation,p.license_type,r.id)
      from private.maintenance_signoff_policy p left join private.crew_records r
        on r.member=auth.uid() and r.kind='license' and r.details->>'licenseType'=p.license_type
        and r.issued<=(now() at time zone 'UTC')::date
        and (r.expires is null or r.expires>=(now() at time zone 'UTC')::date)
      where p.account_id=c.tenant and (i.decision is distinct from 'returned' or p.operation=i.operation)
        and (p.operation='watch'
        or p.operation=case when c.watches='[]' then 'corrective' else 'resolve_watch' end)
    ),'[]'::jsonb))
  from private.signoff_context(report_id) c join private.maintenance_entries e on e.id=report_id
  left join lateral private.last_inspection(e.id) i on true
  where i.decision is distinct from 'pending' and (i.decision is distinct from 'returned' or i.technician=auth.uid())
$$;

create or replace function private.submit_maintenance_signoff(report_id uuid, expected_versions uuid[], operation text,
  executed_on date, description text, license_id uuid, license_revision uuid,
  single_signature boolean, strokes jsonb, uploads jsonb, inspector_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  entry private.maintenance_entries:=private.lock_correction(report_id,false);
  context record;
  last_request private.maintenance_inspections;
  needs_inspector boolean;
  actor uuid:=auth.uid();
  signer_name text;
  today date:=(now() at time zone 'UTC')::date;
  credential private.crew_records;
  evidence jsonb;
  action_id bigint;
  revision uuid:=gen_random_uuid();
begin
  perform from public.accounts where id=entry.account_id for share;
  last_request:=private.last_inspection(entry.id);
  if last_request.decision='pending' or (inspector_id is not null and exists(select from private.maintenance_versions
    where entry_id=entry.id and decision='pending')) then raise serialization_failure; end if;
  if last_request.decision='returned' and (last_request.technician<>actor or last_request.operation<>operation)
    then raise insufficient_privilege; end if;
  needs_inspector:=coalesce(last_request.decision='returned',false) or exists(
    select from private.inspection_rules p where p.account_id=entry.account_id
      and p.operation=submit_maintenance_signoff.operation and p.required);
  if (inspector_id is null and needs_inspector) or inspector_id=actor then raise insufficient_privilege; end if;
  select * into context from private.signoff_context(entry.id);
  if not found or expected_versions is distinct from
    (case when last_request.decision='returned' then array_append(context.versions,last_request.id) else context.versions end) then raise serialization_failure; end if;
  if operation is null or operation not in ('corrective','watch','resolve_watch')
    or (operation='corrective' and context.watches<>'[]')
    or (operation='resolve_watch' and context.watches='[]')
    or single_signature is distinct from (inspector_id is null) or executed_on is null or executed_on not between context.earliest and today
    or coalesce(length(btrim(description)),0) not between 1 and 12000 or description !~ '[^[:space:]]'
    or jsonb_typeof(uploads) is distinct from 'array' then raise invalid_parameter_value; end if;
  if exists (select from jsonb_array_elements(uploads) f where
      jsonb_typeof(f->'name') is distinct from 'string' or jsonb_typeof(f->'mime') is distinct from 'string'
      or jsonb_typeof(f->'data') is distinct from 'string' or length(f->>'data')>204800
      or position(chr(92) in f->>'name')>0)
    then raise invalid_parameter_value; end if;
  if (select sum(octet_length(decode(f->>'data','base64'))) from jsonb_array_elements(uploads) f)>921600
    then raise check_violation; end if;

  perform private.validate_maintenance_strokes(actor,strokes);
  perform from private.technician_aircraft where user_id=actor and aircraft_id=entry.aircraft_id for share;
  if not found then raise insufficient_privilege; end if;
  select r.* into credential from private.crew_records r
    join private.maintenance_signoff_policy p on p.account_id=entry.account_id
      and p.operation=submit_maintenance_signoff.operation and p.license_type=r.details->>'licenseType'
    where r.id=license_id and r.revision=license_revision and r.member=actor and r.kind='license'
      and r.issued<=executed_on and (r.expires is null or r.expires>=today)
      and nullif(btrim(r.details->>'number'),'') is not null
      and nullif(btrim(r.details->>'authority'),'') is not null
    for share of r,p;
  if not found then raise insufficient_privilege; end if;
  signer_name:=private.maintenance_name(actor);
  evidence:=jsonb_build_object('signer',actor,'name',signer_name,'role','technician',
    'signed_at',clock_timestamp(),'version',revision,'points',strokes,'license',credential.details->>'number',
    'credential',jsonb_build_object('record',credential.id,'revision',credential.revision,
      'type',credential.details->>'licenseType','authority',credential.details->>'authority',
      'number',credential.details->>'number','issued',credential.issued,'expires',credential.expires));
  if inspector_id is not null then
    perform from private.inspector_aircraft where user_id=inspector_id and aircraft_id=entry.aircraft_id for share;
    if not found or not exists(select from private.inspector_licenses(entry.aircraft_id,operation,inspector_id))
      then raise insufficient_privilege; end if;
    insert into private.maintenance_inspections(id,entry_id,versions,operation,technician,inspector,
        inspector_name,signature,executed_on,detail)
      values(revision,entry.id,context.versions,operation,actor,inspector_id,private.maintenance_name(inspector_id),
        evidence,executed_on,btrim(description));
    insert into private.inspection_files(version_id,filename,mime,content)
      select revision,f->>'name',f->>'mime',decode(f->>'data','base64') from jsonb_array_elements(uploads) f;
    return revision;
  end if;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(entry.id,case when operation='watch' then 'watch' else 'corrective' end,
      actor,signer_name,'technician') returning id into action_id;
  insert into private.maintenance_versions(id,entry_id,action_id,version,detail,fields,requested_by,decision,signature)
    values(revision,entry.id,action_id,1,btrim(description),jsonb_build_object('executionDate',executed_on,
      'signoff',operation,'singleSignature',true),actor,'original',evidence);
  insert into private.maintenance_attachments(version_id,filename,mime,content)
    select revision,f->>'name',f->>'mime',decode(f->>'data','base64') from jsonb_array_elements(uploads) f;
  return revision;
end;
$$;

create or replace function private.sign_maintenance_action(report_id uuid, expected_versions uuid[], operation text,
  executed_on date, description text, license_id uuid, license_revision uuid,
  single_signature boolean, strokes jsonb, uploads jsonb)
returns uuid language sql security definer set search_path = '' as $$
  select private.submit_maintenance_signoff(report_id,expected_versions,operation,executed_on,description,license_id,license_revision,single_signature,strokes,uploads,null)
$$;

create or replace function private.request_maintenance_inspection(report_id uuid, expected_versions uuid[], operation text,
  executed_on date, description text, license_id uuid, license_revision uuid,
  single_signature boolean, strokes jsonb, uploads jsonb, inspector_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if inspector_id is null then raise invalid_parameter_value; end if;
  return private.submit_maintenance_signoff(report_id,expected_versions,operation,executed_on,description,license_id,license_revision,single_signature,strokes,uploads,inspector_id);
end;
$$;

-- Pending work and returned files are visible only to participants and managers.
-- Never expose the signature paths or another person's credential identifiers.
create function private.maintenance_inspection_history(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'operation',i.operation,'date',i.executed_on,
    'detail',i.detail,'technician',i.signature->>'name','licenseType',i.signature#>>'{credential,type}',
    'signedAt',i.signature->>'signed_at','inspector',i.inspector_name,'decision',i.decision,
    'decidedAt',i.decided_at,'reason',i.reason,
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'name',f.filename,
      'size',octet_length(f.content)) order by f.id) from private.inspection_files f where f.version_id=i.id),'[]'),
    'canReview',i.decision='pending' and s.technician and auth.uid()=i.inspector and a.user_id is not null,
    'licenses',case when i.decision='pending' and auth.uid()=i.inspector then coalesce((
      select jsonb_agg(jsonb_build_object('id',(l.credential).id,'revision',(l.credential).revision,
        'type',(l.credential).details->>'licenseType','number',(l.credential).details->>'number',
        'authority',(l.credential).details->>'authority') order by (l.credential).id)
        from private.inspector_licenses(e.aircraft_id,i.operation,auth.uid()) l),'[]') else '[]'::jsonb end
    ) order by i.requested_at desc,i.id desc),'[]')
  from private.maintenance_inspections i join private.maintenance_entries e on e.id=i.entry_id
  join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
  left join private.inspector_aircraft a on a.aircraft_id=e.aircraft_id and a.user_id=auth.uid()
  where i.entry_id=report_id and (s.manager or (s.technician and (auth.uid()=i.technician
    or (auth.uid()=i.inspector and a.user_id is not null))))
$$;

create function private.review_maintenance_inspection(report_id uuid, inspection_id uuid, approve boolean,
  return_reason text, license_id uuid, license_revision uuid, strokes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  e private.maintenance_entries:=private.lock_correction(report_id,false);
  i private.maintenance_inspections;
  inspector uuid:=auth.uid();
  credential private.crew_records;
  evidence jsonb;
  action_id bigint;
  today date:=(now() at time zone 'UTC')::date;
begin
  select * into i from private.maintenance_inspections
    where id=inspection_id and entry_id=e.id and decision='pending' for update;
  if not found then raise serialization_failure; end if;
  if inspector<>i.inspector or inspector=i.technician then raise insufficient_privilege; end if;
  perform from public.accounts where id=e.account_id for share;
  perform from private.inspector_aircraft where user_id=inspector and aircraft_id=e.aircraft_id for share;
  if not found or not exists(select from private.maintenance_scope() where plane=e.aircraft_id and technician)
    then raise insufficient_privilege; end if;

  if approve is false then
    if coalesce(length(btrim(return_reason)),0) not between 1 and 2000 or return_reason !~ '[^[:space:]]'
      or license_id is not null or license_revision is not null or strokes is not null
      then raise invalid_parameter_value; end if;
    update private.maintenance_inspections set decision='returned',reason=btrim(return_reason),decided_at=clock_timestamp()
      where id=i.id;
    return i.id;
  end if;
  if approve is not true or return_reason is not null then raise invalid_parameter_value; end if;
  if i.versions is distinct from (select versions from private.signoff_context(e.id))
    or exists(select from private.maintenance_versions where entry_id=e.id and decision='pending')
    then raise serialization_failure; end if;

  -- Recheck the exact first signature and both live authorities before posting.
  perform from private.technician_aircraft t
    join private.crew_records r on r.member=t.user_id and r.kind='license'
    join private.maintenance_signoff_policy p on p.account_id=e.account_id and p.operation=i.operation
      and p.license_type=r.details->>'licenseType'
    where t.aircraft_id=e.aircraft_id and t.user_id=i.technician
      and r.id=(i.signature#>>'{credential,record}')::uuid and r.revision=(i.signature#>>'{credential,revision}')::uuid
      and r.issued<=i.executed_on and (r.expires is null or r.expires>=today)
      and exists(select from private.maintenance_scope(i.technician) where plane=e.aircraft_id and technician)
    for share of t,r,p;
  if not found then raise insufficient_privilege; end if;
  select r.* into credential from private.crew_records r
    where r.id=license_id and r.revision=license_revision and r.member=inspector
      and exists (select from private.inspector_licenses(e.aircraft_id,i.operation,inspector) l
        where (l.credential).id=r.id and (l.credential).revision=r.revision)
    for share of r;
  if not found then raise insufficient_privilege; end if;
  perform private.validate_maintenance_strokes(inspector,strokes);
  if private.maintenance_path(i.signature->'points')=private.maintenance_path(strokes)
    then raise exception 'Draw a new signature' using errcode='J1202'; end if;
  evidence:=jsonb_build_object('signer',inspector,'name',private.maintenance_name(inspector),
    'role','technician','signed_at',clock_timestamp(),'version',i.id,'points',strokes,
    'license',credential.details->>'number','credential',jsonb_build_object(
      'record',credential.id,'revision',credential.revision,'type',credential.details->>'licenseType',
      'authority',credential.details->>'authority','number',credential.details->>'number',
      'issued',credential.issued,'expires',credential.expires));
  update private.maintenance_inspections set decision='approved',decided_at=(evidence->>'signed_at')::timestamptz
    where id=i.id;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(e.id,case when i.operation='watch' then 'watch' else 'corrective' end,
      i.technician,i.signature->>'name','technician') returning id into action_id;
  insert into private.maintenance_versions(id,entry_id,action_id,version,detail,fields,requested_by,
      decision,signature,inspector_signature)
    values(i.id,e.id,action_id,1,i.detail,jsonb_build_object('executionDate',i.executed_on,
      'signoff',i.operation,'singleSignature',false,'inspector_required',true,'inspectionId',i.id),
      i.technician,'original',i.signature,evidence);
  insert into private.maintenance_attachments(version_id,filename,mime,content)
    select i.id,filename,mime,content from private.inspection_files where version_id=i.id;
  return i.id;
end;
$$;

revoke all on function private.last_inspection(uuid),private.inspector_licenses(uuid,text,uuid),
  private.submit_maintenance_signoff(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb,uuid)
  from public,anon,authenticated,service_role;

create function public.maintenance_inspection_history(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_inspection_history(report_id)
$$;
revoke all on function private.maintenance_inspection_history(uuid), public.maintenance_inspection_history(uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.maintenance_inspection_history(uuid), public.maintenance_inspection_history(uuid) to authenticated;

create function public.request_maintenance_inspection(report_id uuid, expected_versions uuid[], operation text,
  executed_on date, description text, license_id uuid, license_revision uuid,
  single_signature boolean, strokes jsonb, uploads jsonb, inspector_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  select private.request_maintenance_inspection(report_id,expected_versions,operation,executed_on,description,license_id,license_revision,single_signature,strokes,uploads,inspector_id)
$$;
revoke all on function private.request_maintenance_inspection(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb,uuid), public.request_maintenance_inspection(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb,uuid)
  from public,anon,authenticated,service_role;
grant execute on function private.request_maintenance_inspection(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb,uuid), public.request_maintenance_inspection(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb,uuid) to authenticated;

create function public.review_maintenance_inspection(report_id uuid, inspection_id uuid, approve boolean,
  return_reason text, license_id uuid, license_revision uuid, strokes jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.review_maintenance_inspection(report_id,inspection_id,approve,return_reason,license_id,license_revision,strokes)
$$;
revoke all on function private.review_maintenance_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb), public.review_maintenance_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function private.review_maintenance_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb), public.review_maintenance_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb) to authenticated;

create or replace function private.maintenance_signoff_settings(before_revision integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'account',a.id,'name',a.account_name,'editable',s.editable,'supportsInspections',true,
    'policy',private.signoff_policy_rows(a.id),
    'revision',coalesce((select max(revision) from private.maintenance_signoff_history
      where account_id=a.id),0),
    'history',coalesce((
      select jsonb_agg(jsonb_build_object('revision',h.revision,'at',h.changed_at,
        'actor',h.actor_name,'previous',h.previous,'policy',h.current_policy) order by h.revision desc)
      from (select * from private.maintenance_signoff_history
        where account_id=a.id and (before_revision is null or revision < before_revision)
        order by revision desc limit 10) h
    ),'[]'))
  from private.signoff_settings_access() s join public.accounts a on a.id=s.tenant
$$;
