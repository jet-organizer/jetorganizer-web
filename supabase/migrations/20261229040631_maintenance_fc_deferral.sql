-- JET-40. The intervals and credentials below are test assumptions only.
-- Only the isolated test bootstrap creates auth.local_migrations.
create function private.fc_deferral_options(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with eligible as (
    select e.* from private.maintenance_entries e
    join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id and s.pilot
    where e.id=report_id and to_regclass('auth.local_migrations') is not null
      and exists (select from public.user_roles where user_id=auth.uid() and role_code='pilot')
      and not exists (select from private.maintenance_actions where entry_id=e.id and kind not in ('report','watch'))
      and not exists (select from private.maintenance_versions where entry_id=e.id and decision='pending')
      and coalesce((private.last_inspection(e.id)).decision,'') not in ('pending','returned')
  ), credentials as (
    select r.member, r.id, jsonb_build_object('record',r.id,'revision',r.revision,
      'type',r.details->>'licenseType','number',r.details->>'number','authority',r.details->>'authority',
      'issued',r.issued,'expires',r.expires) as credential
    from private.crew_records r
    where r.kind='license' and r.issued<=(now() at time zone 'UTC')::date
      and (r.expires is null or r.expires>=(now() at time zone 'UTC')::date)
      and r.details->>'number' ~ '[^[:space:]]' and r.details->>'authority' ~ '[^[:space:]]'
      and (case when r.member=auth.uid() then r.details->>'licenseType' in ('Private','Commercial','ATP')
        else r.details->>'licenseType' in ('A&P','Avionics') and exists (
          select from eligible e join private.technician_aircraft t on t.aircraft_id=e.aircraft_id
          join private.maintenance_scope(t.user_id) s on s.plane=e.aircraft_id and s.tenant=e.account_id and s.technician
          join public.user_roles u on u.user_id=t.user_id and u.role_code='technician'
          where t.user_id=r.member) end)
  )
  select jsonb_build_object('pilot',private.maintenance_name(auth.uid()),'date',e.write_up,
    'versions',array_agg(c.version_id order by c.action_id),
    'watches',coalesce(jsonb_agg(jsonb_build_object('id',c.version_id,'actor',c.actor_name,'detail',c.detail)
      order by c.action_id) filter(where c.kind='watch'),'[]'),
    'licenses',coalesce((select jsonb_agg(credential order by id) from credentials where member=auth.uid()),'[]'),
    'advisors',coalesce((select jsonb_agg(jsonb_build_object('name',private.maintenance_name(member),
      'member',member,'credential',credential) order by private.maintenance_name(member),id)
      from credentials where member<>auth.uid()),'[]'))
  from eligible e join private.maintenance_current c on c.entry_id=e.id
  group by e.id,e.write_up having bool_or(c.kind='report')
$$;

create function private.sign_fc_deferral(report_id uuid, expected_versions uuid[], submission jsonb, strokes jsonb, uploads jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid();
  entry private.maintenance_entries;
  options jsonb;
  credential jsonb;
  advisor jsonb;
  category_code text:=submission->>'category';
  days integer;
  due date;
  today date:=(now() at time zone 'UTC')::date;
  field text;
  revision uuid:=gen_random_uuid();
  action_key bigint;
begin
  if to_regclass('auth.local_migrations') is null or actor is null then raise insufficient_privilege; end if;
  entry:=private.lock_correction(report_id,false);
  perform private.validate_maintenance_strokes(actor,strokes);
  perform from private.pilot_aircraft p join public.aircraft a on a.id=p.aircraft_id
    join private.pilot_type_ratings t on t.user_id=p.user_id and t.aircraft_type=a.aircraft_type
    join public.user_roles u on u.user_id=p.user_id and u.role_code='pilot'
    where p.user_id=actor and p.aircraft_id=entry.aircraft_id for share;
  if not found then raise insufficient_privilege; end if;
  perform from private.crew_records where id in ((submission->>'license')::uuid,
    (submission->>'advisorLicense')::uuid) order by id for share;
  if submission->>'guidance'='internal' then
    perform from private.technician_aircraft t join private.crew_records r on r.member=t.user_id
      join public.user_roles u on u.user_id=t.user_id and u.role_code='technician'
      where t.aircraft_id=entry.aircraft_id and r.id=(submission->>'advisorLicense')::uuid for share;
    if not found then raise insufficient_privilege; end if;
  end if;

  -- Rebuild the available choices under lock. No identity or internal license details come from the form.
  options:=private.fc_deferral_options(report_id);
  if options is null or options->'versions' is distinct from to_jsonb(expected_versions)
    then raise serialization_failure; end if;
  select x into credential from jsonb_array_elements(options->'licenses') x
    where x->>'record'=submission->>'license' and x->>'revision'=submission->>'licenseRevision';
  if not found then raise insufficient_privilege; end if;
  if submission->>'guidance'='internal' then
    select x into advisor from jsonb_array_elements(options->'advisors') x
      where x#>>'{credential,record}'=submission->>'advisorLicense'
        and x#>>'{credential,revision}'=submission->>'advisorRevision';
    if not found then raise insufficient_privilege; end if;
  elsif submission->>'guidance'='external' then
    foreach field in array array['firstName','lastName','externalLicense'] loop
      if jsonb_typeof(submission->field) is distinct from 'string' or length(submission->>field)>120
        or submission->>field !~ '[^[:space:]]' then raise invalid_parameter_value; end if;
    end loop;
    advisor:=jsonb_build_object('name',btrim(submission->>'firstName')||' '||btrim(submission->>'lastName'),
      'firstName',btrim(submission->>'firstName'),'lastName',btrim(submission->>'lastName'),
      'credential',jsonb_build_object('number',btrim(submission->>'externalLicense')));
  else raise invalid_parameter_value;
  end if;
  foreach field in array array['mel','transfer','detail'] loop
    if jsonb_typeof(submission->field) is distinct from 'string' or submission->>field !~ '[^[:space:]]'
      or length(submission->>field)>(case when field='detail' then 12000 else 120 end)
      then raise invalid_parameter_value; end if;
  end loop;
  if submission->'singleSignature' is distinct from 'true'::jsonb
    or submission->>'days' is null or submission->>'days' !~ '^[1-9][0-9]{0,6}$'
    then raise invalid_parameter_value; end if;
  days:=case category_code when 'A' then (submission->>'days')::integer when 'B' then 3 when 'C' then 10 when 'D' then 120 end;
  if days is null or days<>(submission->>'days')::integer then raise invalid_parameter_value; end if;
  due:=entry.write_up+days;
  if due<today or due>date '9999-12-31' or due::text is distinct from submission->>'due'
    then raise invalid_parameter_value; end if;

  if jsonb_typeof(uploads) is distinct from 'array' then raise invalid_parameter_value; end if;
  if exists (select from jsonb_array_elements(uploads) f where
    jsonb_typeof(f->'name') is distinct from 'string' or jsonb_typeof(f->'mime') is distinct from 'string'
    or jsonb_typeof(f->'data') is distinct from 'string' or length(f->>'data')>204800
    or position(chr(92) in f->>'name')>0) then raise invalid_parameter_value; end if;
  if (select sum(octet_length(decode(f->>'data','base64'))) from jsonb_array_elements(uploads) f)>921600
    then raise check_violation; end if;

  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(entry.id,'defer',actor,options->>'pilot','pilot') returning id into action_key;
  insert into private.maintenance_versions(id,entry_id,action_id,version,detail,category,due_date,fields,requested_by,decision,signature)
    values(revision,entry.id,action_key,1,btrim(submission->>'detail'),category_code,due,
      jsonb_build_object('executionDate',today,'signoff','fc_deferral','singleSignature',true,
        'mel',btrim(submission->>'mel'),'transfer',btrim(submission->>'transfer'),'days',days,
        'guidance',submission->>'guidance','advisor',advisor),actor,'original',
      jsonb_build_object('signer',actor,'name',options->>'pilot','role','pilot','signed_at',clock_timestamp(),
        'version',revision,'points',strokes,'license',credential->>'number','credential',credential));
  insert into private.maintenance_attachments(version_id,filename,mime,content)
    select revision,f->>'name',f->>'mime',decode(f->>'data','base64') from jsonb_array_elements(uploads) f;
  return revision;
end;
$$;

create function public.fc_deferral_options(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.fc_deferral_options(report_id)
$$;
create function public.sign_fc_deferral(report_id uuid, expected_versions uuid[], submission jsonb, strokes jsonb, uploads jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.sign_fc_deferral(report_id,expected_versions,submission,strokes,uploads)
$$;
revoke all on function public.fc_deferral_options(uuid), private.fc_deferral_options(uuid),
  public.sign_fc_deferral(uuid,uuid[],jsonb,jsonb,jsonb),private.sign_fc_deferral(uuid,uuid[],jsonb,jsonb,jsonb)
  from public,anon,authenticated,service_role;
do $$
begin
  if to_regclass('auth.local_migrations') is not null then
    grant execute on function public.fc_deferral_options(uuid),private.fc_deferral_options(uuid),
      public.sign_fc_deferral(uuid,uuid[],jsonb,jsonb,jsonb),private.sign_fc_deferral(uuid,uuid[],jsonb,jsonb,jsonb)
      to authenticated;
  end if;
end;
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
      'deferral',case when a.kind='defer' and v.fields->>'signoff'='fc_deferral' then jsonb_build_object(
        'category',v.category,'due',v.due_date,'mel',v.fields->>'mel','transfer',v.fields->>'transfer',
        'guidance',v.fields->>'guidance','advisor',v.fields#>>'{advisor,name}',
        'advisorLicense',v.fields#>>'{advisor,credential,number}','license',v.signature->>'license') end,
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
      (a.kind='report' or (v.signature is not null and
        (a.kind in ('watch','corrective') or (a.kind='defer' and v.fields->>'signoff'='fc_deferral'))))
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
