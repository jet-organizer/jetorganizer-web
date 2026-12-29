-- JET-45. The ordered parts belong to the signed work. A file's zero-based
-- index refers to that immutable array, even after a text-only correction.
alter table private.maintenance_inspections add column parts jsonb not null default '[]';
alter table private.inspection_files add column part_index integer check (part_index >= 0);
alter table private.maintenance_attachments add column part_index integer check (part_index >= 0);

-- Continue accepting a plain upload array for existing clients. New clients
-- send {parts, files} together so an older database cannot drop the records
-- and accidentally sign just the text.
create function private.validate_maintenance_parts(parts jsonb, files jsonb, operation text)
returns void language plpgsql immutable set search_path = '' as $$
declare
  part jsonb;
  field text;
  due text;
begin
  if jsonb_typeof(parts) is distinct from 'array' or jsonb_typeof(files) is distinct from 'array'
    then raise invalid_parameter_value; end if;
  if parts <> '[]' and operation not in ('corrective','resolve_watch') then raise invalid_parameter_value; end if;
  for part in select value from jsonb_array_elements(parts) loop
    if jsonb_typeof(part) <> 'object' or
      part - array['partOff','serialOff','partOn','serialOn','tool','due'] <> '{}'
      then raise invalid_parameter_value; end if;
    foreach field in array array['partOff','serialOff','partOn','serialOn','tool'] loop
      if jsonb_typeof(part->field) is distinct from 'string' or length(part->>field)>120
        or (part->>field) ~ '[[:cntrl:]]' or (field<>'tool' and (part->>field) !~ '[^[:space:]]')
        then raise invalid_parameter_value; end if;
    end loop;
    due:=part->>'due';
    if jsonb_typeof(part->'due') is distinct from 'string' or due !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or not pg_input_is_valid(due,'date') then raise invalid_parameter_value; end if;
  end loop;
  if exists(select from jsonb_array_elements(files) f where f ? 'partIndex' and
      (jsonb_typeof(f->'partIndex') is distinct from 'number' or f->>'partIndex' !~ '^[0-9]+$'
        or (f->>'partIndex')::numeric >= jsonb_array_length(parts)))
    then raise invalid_parameter_value; end if;
end;
$$;
revoke all on function private.validate_maintenance_parts(jsonb,jsonb,text) from public,anon,authenticated,service_role;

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
  parts jsonb:='[]';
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
  if jsonb_typeof(uploads)='object' then
    parts:=uploads->'parts';
    uploads:=uploads->'files';
  end if;
  perform private.validate_maintenance_parts(parts,uploads,operation);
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
        inspector_name,signature,executed_on,detail,parts)
      values(revision,entry.id,context.versions,operation,actor,inspector_id,private.maintenance_name(inspector_id),
        evidence,executed_on,btrim(description),parts);
    insert into private.inspection_files(version_id,filename,mime,content,part_index)
      select revision,f->>'name',f->>'mime',decode(f->>'data','base64'),(f->>'partIndex')::integer
      from jsonb_array_elements(uploads) f;
    return revision;
  end if;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(entry.id,case when resolving then 'resolve_dmi' when operation='watch' then 'watch' else 'corrective' end,
      actor,signer_name,'technician') returning id into action_id;
  insert into private.maintenance_versions(id,entry_id,action_id,version,detail,fields,requested_by,decision,signature)
    values(revision,entry.id,action_id,1,btrim(description),jsonb_build_object('executionDate',executed_on,
      'signoff',operation,'singleSignature',true,'parts',parts),actor,'original',evidence);
  insert into private.maintenance_attachments(version_id,filename,mime,content,part_index)
    select revision,f->>'name',f->>'mime',decode(f->>'data','base64'),(f->>'partIndex')::integer
      from jsonb_array_elements(uploads) f;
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
      'signoff',i.operation,'singleSignature',false,'inspector_required',true,'inspectionId',i.id,'parts',i.parts),
      i.technician,'original',i.signature,evidence);
  insert into private.maintenance_attachments(version_id,filename,mime,content,part_index)
    select i.id,filename,mime,content,part_index from private.inspection_files where version_id=i.id;
  return i.id;
end;
$$;

create or replace function private.maintenance_signoff_options(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('technician',private.maintenance_name(auth.uid()),
    'deferral',private.fc_deferral_summary(c.deferral_id),
    'versions',case when i.decision='returned' then array_append(c.versions,i.id) else c.versions end,
    'returned',case when i.decision='returned' then jsonb_build_object('operation',i.operation,
      'parts',i.parts,'detail',i.detail,'date',i.executed_on,'reason',i.reason) end,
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

create or replace function private.maintenance_inspection_history(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'operation',i.operation,'date',i.executed_on,
    'deferral',private.fc_deferral_summary((i.signature->>'deferralVersion')::uuid),
    'parts',i.parts,'detail',i.detail,'technician',i.signature->>'name','licenseType',i.signature#>>'{credential,type}',
    'signedAt',i.signature->>'signed_at','inspector',i.inspector_name,'decision',i.decision,
    'decidedAt',i.decided_at,'reason',i.reason,'assignmentRevision',i.assignment_revision,
    'reassignments',coalesce((select jsonb_agg(jsonb_build_object('revision',h.revision,
      'from',h.previous_name,'to',h.next_name,'actor',h.actor_name,'at',h.changed_at,'reason',h.reason)
      order by h.revision) from private.inspection_reassignments h where h.inspection_id=i.id),'[]'),
    'replacements',case when s.manager and i.decision='pending' then coalesce((
      select jsonb_agg(jsonb_build_object('id',x.person,'name',x.name) order by x.name,x.person)
        from private.replacement_inspectors(e.aircraft_id,i) x),'[]') end,
    'attachments',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'name',f.filename,
      'size',octet_length(f.content),'partIndex',f.part_index) order by f.id) from private.inspection_files f where f.version_id=i.id),'[]'),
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

create or replace function private.maintenance_file_metadata(revision uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',f.id,'name',f.filename,'size',octet_length(f.content),'partIndex',f.part_index))
    order by f.filename,f.id),'[]'::jsonb)
  from private.maintenance_file_versions r join private.maintenance_attachments f on f.id=r.file_id
  where r.version_id=revision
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
      'parts',coalesce(v.fields->'parts','[]'::jsonb),
      'release',case when a.kind='release' and v.fields->>'signoff'='local_release' then
        (select jsonb_build_object('station',v.fields->>'station','license',v.signature->>'license',
          'type',v.signature#>>'{credential,type}','authority',v.signature#>>'{credential,authority}',
          'workVersion',w.version,'workDetail',w.detail)
          from private.maintenance_versions w where w.id=(v.fields->>'work')::uuid and w.entry_id=s.id) end,
      'deferral',case when a.kind='defer' and v.fields->>'signoff'='fc_deferral' then jsonb_build_object(
        'category',v.category,'due',v.due_date,'mel',v.fields->>'mel','transfer',v.fields->>'transfer',
        'guidance',v.fields->>'guidance','advisor',v.fields#>>'{advisor,name}',
        'advisorLicense',v.fields#>>'{advisor,credential,number}','license',v.signature->>'license') end,
      'attachments',private.maintenance_file_metadata(v.id),
      'actor',a.actor_name,'detail',v.detail,'signedAt',v.signature->>'signed_at',
      'inspector',v.inspector_signature is not null,'inspectorName',v.inspector_signature->>'name',
      'inspectedAt',v.inspector_signature->>'signed_at','canRequest',a.kind<>'release' and not s.busy and not s.voided
        and a.actor_id=auth.uid() and private.correction_license(s.aircraft_id,a.actor_id,a.acting_role,v.signature) is not null,
      'ownAction',a.kind<>'release' and a.actor_id=auth.uid() and not s.busy and not s.voided,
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

create or replace function private.maintenance_document(report_id uuid, print_revision uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with revisions as materialized (
    select * from private.maintenance_print_versions(report_id)
  ), selected as (
    select r.number,r.published,(select revision from revisions order by number desc limit 1) latest,
      exists(select from revisions where kind='void') voided
    from revisions r where r.revision=print_revision
  ), effective as (
    select distinct on (r.action_id) r.action_id,r.kind,r.revision,r.number
    from revisions r join selected s on r.number<=s.number
    order by r.action_id,r.number desc
  )
  select jsonb_build_object('folio',e.folio,'date',e.write_up,'reporter',e.reporter_name,
    'station',coalesce(report.report_station,e.station),'registration',e.aircraft_snapshot->>'registration',
    'aircraftType',e.aircraft_snapshot->>'type','serial',e.aircraft_snapshot->>'serial',
    'brand',account.account_name,'logo',account.logo_path,'version',s.number,'published',s.published,
    'latest',s.latest,'historical',s.latest<>print_revision,'voided',s.voided,
    'test',to_regclass('auth.local_migrations') is not null,
    'chapter',report.fields->>'chapter','section',report.fields->>'section',
    'actions',(select jsonb_agg(jsonb_build_object(
      'kind',a.kind,'actor',a.actor_name,'detail',v.detail,'version',v.version,
      'executed',v.fields->>'executionDate','signoff',v.fields->>'signoff',
      'parts',coalesce(v.fields->'parts','[]'::jsonb),
      'signature',private.maintenance_print_signature(v.signature),
      'inspector',private.maintenance_print_signature(v.inspector_signature),
      'files',array(select case when f ? 'partIndex' then 'Part '||((f->>'partIndex')::integer+1)||' - ' else '' end
        ||(f->>'name') from jsonb_array_elements(private.maintenance_file_metadata(v.id)) f),
      'deferral',case when a.kind='defer' then jsonb_build_object('category',v.category,'due',v.due_date,
        'days',v.fields->>'days','mel',v.fields->>'mel','transfer',v.fields->>'transfer',
        'advisor',v.fields#>>'{advisor,name}','license',v.fields#>>'{advisor,credential,number}') end,
      'release',case when a.kind='release' then jsonb_build_object('station',v.fields->>'station',
        'workVersion',(select w.version from private.maintenance_versions w
          where w.entry_id=e.id and w.id::text=v.fields->>'work')) end,
      'amendment',case when v.version>1 then jsonb_build_object('reason',v.reason,'editor',v.editor_name,
        'reviewer',v.reviewer_name,'at',coalesce(v.reviewed_at,v.requested_at)) end
    ) order by a.id) from effective current_action
      join private.maintenance_actions a on a.id=current_action.action_id
      join private.maintenance_versions v on v.id=current_action.revision)
  )
  from selected s join private.maintenance_entries e on e.id=report_id
  join public.accounts account on account.id=e.account_id
  join effective first_action on first_action.kind='report'
  join private.maintenance_versions report on report.id=first_action.revision
$$;
