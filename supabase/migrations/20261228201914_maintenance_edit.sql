-- JET-12. An unsigned report edit takes effect immediately, without forging a review.
alter table private.maintenance_versions
  add column report_station text,
  add column editor_name text,
  drop constraint maintenance_versions_decision_check,
  drop constraint maintenance_versions_check1,
  add constraint maintenance_versions_decision_check
    check (decision in ('original','edited','pending','approved','rejected')),
  add constraint maintenance_review_identity check (
    (decision in ('original','edited','pending') and reviewed_by is null and reviewed_at is null)
    or (decision in ('approved','rejected') and reviewed_by is not null
      and reviewed_by<>requested_by and reviewed_at is not null and reviewed_at>=requested_at)),
  add constraint maintenance_edit_fields check (
    decision<>'edited' or (report_station is not null and length(report_station) between 1 and 120
      and editor_name is not null and signature is null and inspector_signature is null));

drop index private.maintenance_effective_version;
create unique index maintenance_effective_version on private.maintenance_versions(action_id,version desc)
  where decision in ('original','edited','approved');

-- The caller must already have joined maintenance_scope for this entry.
create function private.maintenance_editable(report_id uuid, reporter_id uuid, is_manager boolean)
returns boolean language sql stable set search_path = '' as $$
  select (is_manager or reporter_id=auth.uid())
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
    if new.decision not in ('original','edited','pending') or new.requested_by is distinct from auth.uid()
      or not exists (select from private.maintenance_scope() where plane=plane_id)
      then raise insufficient_privilege; end if;
  end if;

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

create or replace view private.maintenance_current with (security_invoker=true) as
  select a.entry_id,a.id as action_id,a.kind,a.actor_id,a.actor_name,a.created_at,
    v.id as version_id,v.version,v.detail,v.fields,v.category,v.due_date,v.report_station
  from private.maintenance_actions a
  cross join lateral (
    select * from private.maintenance_versions v where v.action_id=a.id
      and v.decision in ('original','edited','approved') order by v.version desc limit 1
  ) v;

-- Reuse immutable uploads across versions without copying their bytes.
create table private.maintenance_retained_files (
  version_id uuid not null references private.maintenance_versions,
  file_id uuid not null references private.maintenance_attachments,
  primary key (version_id,file_id)
);
create index maintenance_retained_file on private.maintenance_retained_files(file_id);
alter table private.maintenance_retained_files enable row level security;
create trigger keep_maintenance_retained_files before update or delete on private.maintenance_retained_files
  for each row execute function private.keep_maintenance_evidence();

create view private.maintenance_file_versions with (security_invoker=true) as
  select version_id,id as file_id from private.maintenance_attachments
  union all
  select version_id,file_id from private.maintenance_retained_files;

revoke all on private.maintenance_retained_files,private.maintenance_file_versions
  from public,anon,authenticated,service_role;

create function private.maintenance_file_metadata(revision uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.filename,'size',octet_length(f.content))
    order by f.filename,f.id),'[]'::jsonb)
  from private.maintenance_file_versions r join private.maintenance_attachments f on f.id=r.file_id
  where r.version_id=revision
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

-- Keep the catalog available for existing reports if no plane currently accepts new entries.
create or replace function private.maintenance_report_options()
returns jsonb language sql stable security definer set search_path = '' as $$
  with fleet as (
    select a.id,a.registration,private.maintenance_readings(a,m.engine_count,m.apu<>'N') as readings,
      coalesce((
        select b.destination from private.aircraft_logbooks b
        where b.aircraft_id=a.id and b.account_id=a.account_id and b.status in ('Filled','Amended')
        order by b.flown desc,b.timing desc,b.updated_at desc,b.id limit 1
      ),nullif(concat_ws(' / ',p.iata_code,coalesce(p.icao_code,p.ident)),'')) as station
    from private.maintenance_scope() s join public.aircraft a on a.id=s.plane and a.account_id=s.tenant
    join public.aircraft_types m on m.aircraft_type=a.aircraft_type
    left join public.airports p on p.id=a.home_base_airport_id
    where a.status='active' and a.uses_aircraft_logbook
  )
  select jsonb_build_object(
    'reporter',coalesce(nullif(u.full_name,''),nullif(concat_ws(' ',u.first_name,u.last_name),''),'Account user'),
    'fleet',coalesce((select jsonb_agg(to_jsonb(f) order by f.registration) from fleet f),'[]'::jsonb),
    'chapters',(select jsonb_agg(jsonb_build_object('id',c.id,'code',c.code,'name',c.description,
      'sections',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'code',s.code,'name',s.description)
        order by s.code::int,s.id) from private.ata_sections s where s.chapter_id=c.id),'[]'::jsonb))
      order by c.code::int,c.id) from private.ata_chapters c))
  from public.users u where u.id=auth.uid() and (exists(select from fleet) or exists (
    select from private.maintenance_scope() s
    join private.maintenance_entries e on e.aircraft_id=s.plane and e.account_id=s.tenant
    where private.maintenance_editable(e.id,e.reporter,s.manager)
  ))
$$;

-- History and downloads expose only published report versions in the caller's current scope.
create function private.maintenance_report_history(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'version',v.version,'date',v.requested_at,'editor',coalesce(v.editor_name,
      case when v.version=1 then e.reporter_name end,u.full_name,'Account user'),
    'reason',v.reason,'detail',v.detail,'station',coalesce(v.report_station,e.station),
    'ata',v.fields,'attachments',private.maintenance_file_metadata(v.id)
  ) order by v.version desc),'[]'::jsonb)
  from private.maintenance_entries e
  join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
  join private.maintenance_actions a on a.entry_id=e.id and a.kind='report'
  join private.maintenance_versions v on v.action_id=a.id
  left join public.users u on u.id=v.requested_by
  where e.id=report_id and v.decision in ('original','edited','approved')
$$;

create or replace function private.maintenance_attachment(file_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name',f.filename,'mime',f.mime,'data',encode(f.content,'base64'))
    from private.maintenance_attachments f
    join private.maintenance_versions v on v.id=f.version_id and v.decision in ('original','edited','approved')
    join private.maintenance_actions a on a.id=v.action_id and a.kind='report'
    join private.maintenance_entries e on e.id=a.entry_id
    join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
    where f.id=file_id
$$;

create function private.edit_maintenance_report(report_id uuid, expected_version uuid,
  station_code text, discrepancy text, ata_chapter text, ata_section text,
  change_reason text, removed_files uuid[], uploads jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  entry private.maintenance_entries;
  prior private.maintenance_current;
  actor_name text;
  classification jsonb;
  revision uuid;
  current_files uuid[];
begin
  select e.* into entry from private.maintenance_entries e
    join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
    where e.id=report_id and (s.manager or e.reporter=auth.uid()) for update of e;
  if not found or not exists (
    select from private.maintenance_scope() s where s.plane=entry.aircraft_id and s.tenant=entry.account_id
      and private.maintenance_editable(entry.id,entry.reporter,s.manager)
  ) then raise insufficient_privilege; end if;
  select * into strict prior from private.maintenance_current
    where entry_id=entry.id and kind='report';
  if expected_version is distinct from prior.version_id then raise serialization_failure; end if;

  station_code:=btrim(station_code);
  discrepancy:=btrim(discrepancy);
  change_reason:=btrim(change_reason);
  if coalesce(length(station_code),0) not between 1 and 120 or station_code !~ '[^[:space:]]'
    or coalesce(length(discrepancy),0) not between 1 and 12000 or discrepancy !~ '[^[:space:]]'
    or coalesce(length(change_reason),0) not between 1 and 2000 or change_reason !~ '[^[:space:]]'
    or removed_files is null or jsonb_typeof(uploads) is distinct from 'array'
    then raise invalid_parameter_value; end if;
  -- Preserve unchanged historical labels, including pre-catalog entries.
  if coalesce(prior.fields->>'chapterId',prior.fields->>'chapter') is not distinct from ata_chapter
    and coalesce(prior.fields->>'sectionId',prior.fields->>'section') is not distinct from ata_section
    then classification:=prior.fields;
  else classification:=private.maintenance_ata(ata_chapter,ata_section); end if;

  select array(select file_id from private.maintenance_file_versions where version_id=prior.version_id)
    into current_files;
  if not removed_files <@ current_files or cardinality(removed_files)<>(select count(distinct x) from unnest(removed_files) x)
    then raise invalid_parameter_value; end if;
  if station_code=coalesce(prior.report_station,entry.station) and discrepancy=prior.detail
    and classification=prior.fields and cardinality(removed_files)=0 and uploads='[]'::jsonb
    then raise exception 'No report changes' using errcode='J1201'; end if;
  if exists (select from jsonb_array_elements(uploads) f where
      jsonb_typeof(f->'name') is distinct from 'string' or jsonb_typeof(f->'mime') is distinct from 'string'
      or jsonb_typeof(f->'data') is distinct from 'string' or length(f->>'data')>204800
      or position(chr(92) in f->>'name')>0)
    then raise invalid_parameter_value; end if;
  if (select coalesce(sum(octet_length(content)),0) from private.maintenance_attachments
        where id=any(current_files) and not (id=any(removed_files)))
    + (select coalesce(sum(octet_length(decode(f->>'data','base64'))),0) from jsonb_array_elements(uploads) f)>921600
    then raise check_violation; end if;
  select coalesce(nullif(full_name,''),nullif(concat_ws(' ',first_name,last_name),''),'Account user')
    into strict actor_name from public.users where id=auth.uid();
  insert into private.maintenance_versions(entry_id,action_id,version,detail,fields,requested_by,decision,
    report_station,editor_name,reason)
    values(entry.id,prior.action_id,prior.version+1,discrepancy,classification,auth.uid(),'edited',
      station_code,actor_name,change_reason) returning id into revision;
  insert into private.maintenance_retained_files(version_id,file_id)
    select revision,file_id from unnest(current_files) file_id where not (file_id=any(removed_files));
  insert into private.maintenance_attachments(version_id,filename,mime,content)
    select revision,f->>'name',f->>'mime',decode(f->>'data','base64') from jsonb_array_elements(uploads) f;
  return jsonb_build_object('id',entry.id,'folio',entry.folio);
end;
$$;

create function public.maintenance_report_history(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_report_history(report_id)
$$;
create function public.edit_maintenance_report(report_id uuid, expected_version uuid,
  station_code text, discrepancy text, ata_chapter text, ata_section text,
  change_reason text, removed_files uuid[], uploads jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.edit_maintenance_report(report_id,expected_version,station_code,discrepancy,
    ata_chapter,ata_section,change_reason,removed_files,uploads)
$$;

revoke all on function private.maintenance_editable(uuid,uuid,boolean),private.maintenance_file_metadata(uuid),
  private.maintenance_report_history(uuid),public.maintenance_report_history(uuid),
  private.edit_maintenance_report(uuid,uuid,text,text,text,text,text,uuid[],jsonb),
  public.edit_maintenance_report(uuid,uuid,text,text,text,text,text,uuid[],jsonb)
  from public,anon,authenticated,service_role;
grant execute on function private.maintenance_report_history(uuid),public.maintenance_report_history(uuid),
  private.edit_maintenance_report(uuid,uuid,text,text,text,text,text,uuid[],jsonb),
  public.edit_maintenance_report(uuid,uuid,text,text,text,text,text,uuid[],jsonb)
  to authenticated;
