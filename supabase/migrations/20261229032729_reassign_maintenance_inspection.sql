-- JET-12. Keep the signed request and its file IDs stable. Each revision
-- preserves the prior assignment and the name snapshots at the time of change.
alter table private.maintenance_inspections add column assignment_revision integer not null default 0;
create table private.inspection_reassignments (
  inspection_id uuid not null references private.maintenance_inspections(id),
  revision integer not null check (revision>0),
  previous_inspector uuid not null,
  previous_name text not null,
  next_inspector uuid not null,
  next_name text not null,
  changed_by uuid not null,
  actor_name text not null,
  changed_at timestamptz not null default clock_timestamp(),
  reason text not null check (length(reason) between 1 and 2000 and reason ~ '[^[:space:]]'),
  primary key (inspection_id,revision),
  check (next_inspector not in (previous_inspector,changed_by))
);
alter table private.inspection_reassignments enable row level security;
revoke all on private.inspection_reassignments from public,anon,authenticated,service_role;
create trigger keep_inspection_reassignments before update or delete on private.inspection_reassignments
  for each row execute function private.keep_maintenance_evidence();

create or replace function private.guard_inspection_request() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op='DELETE' or old.decision<>'pending' or auth.uid() is null then raise insufficient_privilege; end if;
  if new.decision='pending' then
    if (to_jsonb(new)-'{inspector,inspector_name,assignment_revision}'::text[])
        is distinct from (to_jsonb(old)-'{inspector,inspector_name,assignment_revision}'::text[])
      or new.assignment_revision<>old.assignment_revision+1
      or not exists (select from private.inspection_reassignments h
        where h.inspection_id=old.id and h.revision=new.assignment_revision and h.changed_by=auth.uid()
          and h.previous_inspector=old.inspector and h.previous_name=old.inspector_name
          and h.next_inspector=new.inspector and h.next_name=new.inspector_name)
      then raise insufficient_privilege; end if;
  elsif new.decision not in ('approved','returned') or old.inspector<>auth.uid()
    or (to_jsonb(new)-'{decision,decided_at,reason}'::text[])
      is distinct from (to_jsonb(old)-'{decision,decided_at,reason}'::text[])
    then raise insufficient_privilege; end if;
  return new;
end;
$$;

-- Use the same live eligibility rule for the picker and the write.
create function private.replacement_inspectors(plane_id uuid, request private.maintenance_inspections)
returns table (person uuid, name text) language sql stable set search_path = '' as $$
  select distinct l.person,private.maintenance_name(l.person)
    from private.inspector_licenses(plane_id,request.operation) l
    where l.person not in (request.technician,request.inspector,auth.uid())
$$;
revoke all on function private.replacement_inspectors(uuid,private.maintenance_inspections)
  from public,anon,authenticated,service_role;

create function private.reassign_maintenance_inspection(report_id uuid, inspection_id uuid,
  expected_revision integer, inspector_id uuid, reason text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  e private.maintenance_entries:=private.lock_correction(report_id,true);
  i private.maintenance_inspections;
  replacement text;
begin
  select * into i from private.maintenance_inspections
    where id=inspection_id and entry_id=e.id and decision='pending' for update;
  if not found or i.assignment_revision is distinct from expected_revision
    or i.versions is distinct from array(select version_id from private.maintenance_current
      where entry_id=e.id order by action_id)
    or exists(select from private.maintenance_actions where entry_id=e.id and kind not in ('report','watch'))
    or exists(select from private.maintenance_versions where entry_id=e.id and decision='pending')
    then raise serialization_failure; end if;
  if reason is null or length(btrim(reason)) not between 1 and 2000 or reason !~ '[^[:space:]]'
    then raise invalid_parameter_value; end if;

  perform from public.accounts where id=e.account_id for share;
  perform from private.inspector_aircraft where user_id=inspector_id and aircraft_id=e.aircraft_id for share;
  if not found then raise insufficient_privilege; end if;
  select name into replacement from private.replacement_inspectors(e.aircraft_id,i) where person=inspector_id;
  if not found then raise insufficient_privilege; end if;

  insert into private.inspection_reassignments(inspection_id,revision,previous_inspector,previous_name,
      next_inspector,next_name,changed_by,actor_name,reason)
    values(i.id,i.assignment_revision+1,i.inspector,i.inspector_name,inspector_id,replacement,
      auth.uid(),private.maintenance_name(auth.uid()),btrim(reason));
  update private.maintenance_inspections set inspector=inspector_id,inspector_name=replacement,
    assignment_revision=i.assignment_revision+1 where id=i.id;
  return i.assignment_revision+1;
end;
$$;
create function public.reassign_maintenance_inspection(report_id uuid, inspection_id uuid,
  expected_revision integer, inspector_id uuid, reason text)
returns integer language sql security invoker set search_path = '' as $$
  select private.reassign_maintenance_inspection(report_id,inspection_id,expected_revision,inspector_id,reason)
$$;
revoke all on function private.reassign_maintenance_inspection(uuid,uuid,integer,uuid,text),
  public.reassign_maintenance_inspection(uuid,uuid,integer,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.reassign_maintenance_inspection(uuid,uuid,integer,uuid,text),
  public.reassign_maintenance_inspection(uuid,uuid,integer,uuid,text) to authenticated;

-- Older clients may decide only the original assignment. Check the revision
-- under the same entry lock even if the first inspector is later selected again.
drop function public.review_maintenance_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb);
revoke all on function private.review_maintenance_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb)
  from public,anon,authenticated,service_role;
create function private.review_assigned_inspection(report_id uuid, inspection_id uuid, approve boolean,
  return_reason text, license_id uuid, license_revision uuid, strokes jsonb, expected_revision integer)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform private.lock_correction(report_id,false);
  if not exists(select from private.maintenance_inspections
    where id=inspection_id and entry_id=report_id and assignment_revision=expected_revision)
    then raise serialization_failure; end if;
  return private.review_maintenance_inspection(report_id,inspection_id,approve,return_reason,
    license_id,license_revision,strokes);
end;
$$;
create function public.review_maintenance_inspection(report_id uuid, inspection_id uuid, approve boolean,
  return_reason text, license_id uuid, license_revision uuid, strokes jsonb, expected_revision integer default 0)
returns uuid language sql security invoker set search_path = '' as $$
  select private.review_assigned_inspection(report_id,inspection_id,approve,return_reason,
    license_id,license_revision,strokes,expected_revision)
$$;
revoke all on function private.review_assigned_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb,integer),
  public.review_maintenance_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb,integer)
  from public,anon,authenticated,service_role;
grant execute on function private.review_assigned_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb,integer),
  public.review_maintenance_inspection(uuid,uuid,boolean,text,uuid,uuid,jsonb,integer) to authenticated;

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
    'canReassign',e.manager and i.decision='pending' and not f.closed and not f.voided,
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
create or replace function private.maintenance_inspection_history(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'operation',i.operation,'date',i.executed_on,
    'detail',i.detail,'technician',i.signature->>'name','licenseType',i.signature#>>'{credential,type}',
    'signedAt',i.signature->>'signed_at','inspector',i.inspector_name,'decision',i.decision,
    'decidedAt',i.decided_at,'reason',i.reason,'assignmentRevision',i.assignment_revision,
    'reassignments',coalesce((select jsonb_agg(jsonb_build_object('revision',h.revision,
      'from',h.previous_name,'to',h.next_name,'actor',h.actor_name,'at',h.changed_at,'reason',h.reason)
      order by h.revision) from private.inspection_reassignments h where h.inspection_id=i.id),'[]'),
    'replacements',case when s.manager and i.decision='pending' then coalesce((
      select jsonb_agg(jsonb_build_object('id',x.person,'name',x.name) order by x.name,x.person)
        from private.replacement_inspectors(e.aircraft_id,i) x),'[]') end,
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
