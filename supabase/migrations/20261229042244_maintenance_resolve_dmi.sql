-- JET-41. A resolution is a distinct event using the corrective license and inspection policy.
-- Only the isolated training database can resolve a signed FC deferral. Expiry is not a closure.
create function private.active_fc_deferral(report_id uuid)
returns uuid language sql stable set search_path = '' as $$
  select c.version_id from private.maintenance_current c
    join private.maintenance_versions v on v.id=c.version_id
    where to_regclass('auth.local_migrations') is not null and c.entry_id=report_id
      and c.kind='defer' and c.fields->>'signoff'='fc_deferral' and v.signature is not null
      and c.fields->>'executionDate' is not null
      and not exists(select from private.maintenance_actions a where a.entry_id=c.entry_id
        and a.kind not in ('report','watch') and a.id<>c.action_id)
      and not exists(select from private.maintenance_versions p where p.entry_id=c.entry_id and p.decision='pending')
$$;

-- The version captured by an inspection continues to identify the exact work reviewed.
create function private.fc_deferral_summary(revision uuid)
returns jsonb language sql stable strict set search_path = '' as $$
  select jsonb_build_object('id',v.id,'category',v.category,'due',v.due_date,
    'date',v.fields->>'executionDate','mel',v.fields->>'mel','transfer',v.fields->>'transfer',
    'pilot',a.actor_name,'detail',v.detail)
  from private.maintenance_versions v join private.maintenance_actions a on a.id=v.action_id
  where to_regclass('auth.local_migrations') is not null
    and v.id=revision and a.kind='defer' and v.fields->>'signoff'='fc_deferral'
$$;
revoke all on function private.active_fc_deferral(uuid),private.fc_deferral_summary(uuid)
  from public,anon,authenticated,service_role;

-- The same context is checked at initial signing and again on inspector approval.
drop function private.signoff_context(uuid);

create or replace function private.signoff_context(report_id uuid)
returns table (tenant uuid, versions uuid[], earliest date, watches jsonb, deferral_id uuid)
language sql stable set search_path = '' as $$
  select e.account_id,array_agg(c.version_id order by c.action_id),
    greatest(e.write_up,max((c.fields->>'executionDate')::date) filter (where c.kind in ('watch','defer'))),
    coalesce(jsonb_agg(jsonb_build_object('id',c.version_id,'detail',c.detail,'actor',c.actor_name,
      'date',c.fields->>'executionDate') order by c.action_id) filter (where c.kind='watch'),'[]'::jsonb),
    (array_agg(c.version_id) filter (where c.kind='defer'))[1]
  from private.maintenance_entries e
  join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id and s.technician
  join private.maintenance_current c on c.entry_id=e.id
  where e.id=report_id and (
    not exists(select from private.maintenance_actions a where a.entry_id=e.id and a.kind not in ('report','watch'))
    or private.active_fc_deferral(e.id) is not null)
  group by e.id
  having bool_or(c.kind='report')
$$;
revoke all on function private.signoff_context(uuid) from public,anon,authenticated,service_role;

create or replace function private.maintenance_signoff_options(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('technician',private.maintenance_name(auth.uid()),
    'deferral',private.fc_deferral_summary(c.deferral_id),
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
        and case when c.deferral_id is not null then p.operation='corrective'
          else p.operation='watch' or p.operation=case when c.watches='[]' then 'corrective' else 'resolve_watch' end end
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
  resolving boolean:=operation='resolve_dmi';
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
  -- The client must explicitly request resolution. Never reinterpret an ordinary corrective signoff.
  if resolving then
    if to_regclass('auth.local_migrations') is null then raise insufficient_privilege; end if;
    operation:='corrective';
  end if;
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
    or resolving is distinct from (context.deferral_id is not null)
    or (not resolving and operation='corrective' and context.watches<>'[]')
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
  if resolving then
    evidence:=evidence||jsonb_build_object('deferralVersion',context.deferral_id);
  end if;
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
    values(entry.id,case when resolving then 'resolve_dmi' when operation='watch' then 'watch' else 'corrective' end,
      actor,signer_name,'technician') returning id into action_id;
  insert into private.maintenance_versions(id,entry_id,action_id,version,detail,fields,requested_by,decision,signature)
    values(revision,entry.id,action_id,1,btrim(description),jsonb_build_object('executionDate',executed_on,
      'signoff',operation,'singleSignature',true),actor,'original',evidence);
  insert into private.maintenance_attachments(version_id,filename,mime,content)
    select revision,f->>'name',f->>'mime',decode(f->>'data','base64') from jsonb_array_elements(uploads) f;
  return revision;
end;
$$;

create or replace function private.review_maintenance_inspection(report_id uuid, inspection_id uuid, approve boolean,
  return_reason text, license_id uuid, license_revision uuid, strokes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  e private.maintenance_entries:=private.lock_correction(report_id,false);
  i private.maintenance_inspections;
  inspector uuid:=auth.uid();
  context record;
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
  select * into context from private.signoff_context(e.id);
  if not found or i.versions is distinct from context.versions
    or i.signature->>'deferralVersion' is distinct from context.deferral_id::text
    or (context.deferral_id is not null and i.operation<>'corrective')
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
    values(e.id,case when context.deferral_id is not null then 'resolve_dmi' when i.operation='watch' then 'watch' else 'corrective' end,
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

create or replace function private.reassign_maintenance_inspection(report_id uuid, inspection_id uuid,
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
    or (case when i.signature ? 'deferralVersion'
      then i.signature->>'deferralVersion' is distinct from private.active_fc_deferral(e.id)::text
      else exists(select from private.maintenance_actions where entry_id=e.id and kind not in ('report','watch')) end)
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

create or replace function private.maintenance_inspection_history(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'operation',i.operation,'date',i.executed_on,
    'deferral',private.fc_deferral_summary((i.signature->>'deferralVersion')::uuid),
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
    'canResolveDmi',e.technician and f.deferred>coalesce(f.resolved,0) and not f.voided
      and i.decision is distinct from 'pending' and (i.decision is distinct from 'returned' or i.technician=auth.uid())
      and private.active_fc_deferral(e.id) is not null,
    'canReassign',e.manager and i.decision='pending' and not f.voided
      and (not f.closed or (i.signature->>'deferralVersion'=private.active_fc_deferral(e.id)::text)),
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

create or replace function private.maintenance_attachment(file_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name',f.filename,'mime',f.mime,'data',encode(f.content,'base64'))
    from private.maintenance_attachments f
    join private.maintenance_versions v on v.id=f.version_id and v.decision in ('original','edited','approved')
    join private.maintenance_actions a on a.id=v.action_id and
      (a.kind='report' or (v.signature is not null and
        (a.kind in ('watch','corrective') or (a.kind='defer' and v.fields->>'signoff'='fc_deferral')
          or (a.kind='resolve_dmi' and to_regclass('auth.local_migrations') is not null))))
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
