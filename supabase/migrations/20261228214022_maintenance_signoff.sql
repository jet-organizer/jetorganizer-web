-- JET-12. Keep original signoffs and subsequent corrections on the same signature checks.
create function private.validate_maintenance_strokes(actor uuid, strokes jsonb)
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
  if exists (select from private.maintenance_versions v where
    (v.signature->>'signer'=actor::text and private.maintenance_path(v.signature->'points')=path)
    or (v.inspector_signature->>'signer'=actor::text and private.maintenance_path(v.inspector_signature->'points')=path))
    then raise exception 'Draw a new signature' using errcode='J1202'; end if;
end;
$$;
revoke all on function private.validate_maintenance_strokes(uuid,jsonb) from public,anon,authenticated,service_role;

create or replace function private.correction_signature(plane_id uuid, actor uuid, role_name text, original jsonb,
  proposal uuid, strokes jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare
  credential jsonb;
begin
  if actor is distinct from auth.uid() or actor is null then raise insufficient_privilege; end if;
  credential:=private.correction_license(plane_id,actor,role_name,original);
  if credential is null then raise insufficient_privilege; end if;
  perform private.validate_maintenance_strokes(actor,strokes);
  return jsonb_build_object('signer',actor,'name',private.maintenance_name(actor),'role',role_name,
    'license',credential->>'number','credential',credential,'signed_at',clock_timestamp(),
    'proposal',proposal,'points',strokes);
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
    'canSignoff',e.technician and not f.closed and not f.voided,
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

create or replace function private.maintenance_corrections(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with scope as (
    select e.id,e.aircraft_id,s.manager,
      (select max(id) from private.maintenance_actions where entry_id=e.id) as latest,
      exists(select from private.maintenance_actions where entry_id=e.id and kind='void') as voided,
      exists(select from private.maintenance_versions where entry_id=e.id and decision='pending') as busy
    from private.maintenance_entries e join private.maintenance_scope() s
      on s.plane=e.aircraft_id and s.tenant=e.account_id where e.id=report_id
  )
  select jsonb_build_object('latest',s.latest::text,'actions',(
    select jsonb_agg(jsonb_build_object('id',v.id,'version',v.version,'kind',a.kind,
      'executionDate',v.fields->>'executionDate','signoff',v.fields->>'signoff',
      'attachments',private.maintenance_file_metadata(v.id),
      'actor',a.actor_name,'detail',v.detail,'signedAt',v.signature->>'signed_at',
      'inspector',v.inspector_signature is not null,'canRequest',not s.busy and not s.voided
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
            and private.correction_license(s.aircraft_id,auth.uid(),'technician',b.inspector_signature) is not null,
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
$$;

-- A row authorizes a single-signature workflow for one account, action and license type.
-- No operational account is opted in by the migration.
create table private.maintenance_signoff_policy (
  account_id uuid not null references public.accounts(id) on delete cascade,
  operation text not null check (operation in ('watch','corrective','resolve_watch')),
  license_type text not null check (btrim(license_type)<>''),
  primary key(account_id,operation,license_type)
);
alter table private.maintenance_signoff_policy enable row level security;
revoke all on private.maintenance_signoff_policy from public,anon,authenticated,service_role;

-- One ordered set of effective versions captures changes to both the report and any earlier watch.
create function private.signoff_context(report_id uuid)
returns table (tenant uuid, versions uuid[], earliest date, watches jsonb)
language sql stable set search_path = '' as $$
  select e.account_id,array_agg(c.version_id order by c.action_id),
    greatest(e.write_up,max((c.fields->>'executionDate')::date) filter (where c.kind='watch')),
    coalesce(jsonb_agg(jsonb_build_object('id',c.version_id,'detail',c.detail,'actor',c.actor_name,
      'date',c.fields->>'executionDate') order by c.action_id) filter (where c.kind='watch'),'[]'::jsonb)
  from private.maintenance_entries e
  join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id and s.technician
  join private.maintenance_current c on c.entry_id=e.id
  where e.id=report_id and not exists (select from private.maintenance_actions a
    where a.entry_id=e.id and a.kind not in ('report','watch'))
  group by e.id
  having bool_or(c.kind='report')
$$;

create function private.maintenance_signoff_options(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('technician',private.maintenance_name(auth.uid()),
    'versions',c.versions,'earliest',c.earliest,'watches',c.watches,
    'choices',coalesce((
      select jsonb_agg(jsonb_build_object('operation',p.operation,'type',p.license_type,
        'id',r.id,'revision',r.revision,'number',r.details->>'number','authority',r.details->>'authority',
        'issued',r.issued,'expires',r.expires) order by p.operation,p.license_type,r.id)
      from private.maintenance_signoff_policy p left join private.crew_records r
        on r.member=auth.uid() and r.kind='license' and r.details->>'licenseType'=p.license_type
        and r.issued<=(now() at time zone 'UTC')::date
        and (r.expires is null or r.expires>=(now() at time zone 'UTC')::date)
      where p.account_id=c.tenant and (p.operation='watch'
        or p.operation=case when c.watches='[]' then 'corrective' else 'resolve_watch' end)
    ),'[]'::jsonb))
  from private.signoff_context(report_id) c
$$;

create function private.sign_maintenance_action(report_id uuid, expected_versions uuid[], operation text,
  executed_on date, description text, license_id uuid, license_revision uuid,
  single_signature boolean, strokes jsonb, uploads jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  entry private.maintenance_entries:=private.lock_correction(report_id,false);
  context record;
  actor uuid:=auth.uid();
  signer_name text;
  today date:=(now() at time zone 'UTC')::date;
  credential private.crew_records;
  evidence jsonb;
  action_id bigint;
  revision uuid:=gen_random_uuid();
begin
  select * into context from private.signoff_context(entry.id);
  if not found or expected_versions is distinct from context.versions then raise serialization_failure; end if;
  if operation is null or operation not in ('corrective','watch','resolve_watch')
    or (operation='corrective' and context.watches<>'[]')
    or (operation='resolve_watch' and context.watches='[]')
    or single_signature is not true or executed_on is null or executed_on not between context.earliest and today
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
  select r.* into credential from private.crew_records r
    join private.maintenance_signoff_policy p on p.account_id=entry.account_id
      and p.operation=sign_maintenance_action.operation and p.license_type=r.details->>'licenseType'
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

create function public.maintenance_signoff_options(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_signoff_options(report_id)
$$;

create function public.sign_maintenance_action(report_id uuid, expected_versions uuid[], operation text,
  executed_on date, description text, license_id uuid, license_revision uuid,
  single_signature boolean, strokes jsonb, uploads jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.sign_maintenance_action(report_id,expected_versions,operation,executed_on,
    description,license_id,license_revision,single_signature,strokes,uploads)
$$;

revoke all on function private.signoff_context(uuid),
  private.maintenance_signoff_options(uuid),public.maintenance_signoff_options(uuid),
  private.sign_maintenance_action(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb),
  public.sign_maintenance_action(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function private.maintenance_signoff_options(uuid),public.maintenance_signoff_options(uuid),
  private.sign_maintenance_action(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb),
  public.sign_maintenance_action(uuid,uuid[],text,date,text,uuid,uuid,boolean,jsonb,jsonb)
  to authenticated;
