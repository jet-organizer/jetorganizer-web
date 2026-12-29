-- JET-44. An aircraft assignment, a corrective signoff or an inspection alone never grants release authority.
create table private.maintenance_release_authority (
  user_id uuid not null,
  aircraft_id uuid not null,
  primary key (user_id,aircraft_id),
  foreign key (user_id,aircraft_id) references private.technician_aircraft(user_id,aircraft_id) on delete cascade
);
alter table private.maintenance_release_authority enable row level security;
revoke all on private.maintenance_release_authority from public,anon,authenticated,service_role;

create function private.release_licenses(plane_id uuid)
returns setof private.crew_records language sql stable set search_path = '' as $$
  select r.* from private.maintenance_release_authority a
  join private.crew_records r on r.member=a.user_id and r.kind='license'
  where to_regclass('auth.local_migrations') is not null and a.user_id=auth.uid() and a.aircraft_id=plane_id
    and r.details->>'licenseType'='A&P' and r.details->>'authority' ~ '[^[:space:]]'
    and r.details->>'number' ~ '[^[:space:]]' and r.issued<=(now() at time zone 'UTC')::date
    and (r.expires is null or r.expires>=(now() at time zone 'UTC')::date)
$$;

-- Select only the effective signed closure. A resolved DMI can still carry an independent watch.
create function private.release_work(report_id uuid)
returns uuid language sql stable set search_path = '' as $$
  with current_work as materialized (
    select c.kind,c.action_id,c.version_id from private.maintenance_current c where c.entry_id=report_id
  )
  select v.id from current_work w join private.maintenance_versions v on v.id=w.version_id
  where to_regclass('auth.local_migrations') is not null and w.kind in ('corrective','resolve_dmi')
    and w.action_id=(select max(action_id) from current_work)
    and v.signature is not null and v.fields->>'executionDate' is not null
    and (v.fields->>'inspector_required' is distinct from 'true' or v.inspector_signature is not null)
    and not exists(select from current_work where kind in ('void','release'))
    and not exists(select from current_work where kind='watch' and w.kind='resolve_dmi')
    and not exists(select from current_work where kind='defer' and w.kind='corrective')
    and not exists(select from private.maintenance_versions where entry_id=report_id and decision='pending')
    and not exists(select from private.last_inspection(report_id) where decision in ('pending','returned'))
$$;
revoke all on function private.release_licenses(uuid),private.release_work(uuid)
  from public,anon,authenticated,service_role;

create function private.maintenance_release_options(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('signer',private.maintenance_name(auth.uid()),'work',v.id,
    'detail',v.detail,'workDate',v.fields->>'executionDate','version',v.version,
    'versions',array(select version_id from private.maintenance_current where entry_id=e.id order by action_id),
    'licenses',l.licenses)
  from private.maintenance_entries e join private.maintenance_scope() s
    on s.plane=e.aircraft_id and s.tenant=e.account_id and s.technician
  join private.maintenance_versions v on v.id=private.release_work(e.id) and v.entry_id=e.id
  cross join lateral (
    select jsonb_agg(jsonb_build_object('id',r.id,'revision',r.revision,'issued',r.issued,
      'number',r.details->>'number','authority',r.details->>'authority') order by r.id) licenses
    from private.release_licenses(e.aircraft_id) r
  ) l where e.id=report_id and l.licenses is not null
$$;

create function private.sign_maintenance_release(report_id uuid, expected_versions uuid[], work_id uuid,
  inspection_type text, station text, released_on date, license_id uuid, license_revision uuid, strokes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  entry private.maintenance_entries:=private.lock_correction(report_id,false);
  actor uuid:=auth.uid();
  work private.maintenance_versions;
  credential private.crew_records;
  signer text;
  revision uuid:=gen_random_uuid();
  action_id bigint;
begin
  if to_regclass('auth.local_migrations') is null then raise insufficient_privilege; end if;
  perform private.validate_maintenance_strokes(actor,strokes);
  perform from private.maintenance_release_authority a join private.technician_aircraft t using (user_id,aircraft_id)
    where a.user_id=actor and a.aircraft_id=entry.aircraft_id for share of a,t;
  if not found or not exists(select from private.maintenance_scope() where technician
    and plane=entry.aircraft_id and tenant=entry.account_id) then raise insufficient_privilege; end if;
  select v.* into work from private.maintenance_versions v where v.id=private.release_work(entry.id)
    and v.id=work_id and v.entry_id=entry.id;
  if not found or expected_versions is distinct from array(select c.version_id from private.maintenance_current c
    where c.entry_id=entry.id order by c.action_id) then raise serialization_failure; end if;
  if released_on is null or released_on not between (work.fields->>'executionDate')::date and (now() at time zone 'UTC')::date
    or coalesce(length(btrim(inspection_type)),0) not between 1 and 120 or inspection_type !~ '[^[:space:]]'
    or coalesce(length(btrim(station)),0) not between 1 and 120 or station !~ '[^[:space:]]'
    then raise invalid_parameter_value; end if;
  select r.* into credential from private.crew_records r
    where r.id=license_id and r.revision=license_revision and r.issued<=released_on
      and exists(select from private.release_licenses(entry.aircraft_id) l where l.id=r.id and l.revision=r.revision)
    for share;
  if not found then raise insufficient_privilege; end if;
  if private.maintenance_path(strokes) in (private.maintenance_path(work.signature->'points'),
      private.maintenance_path(work.inspector_signature->'points')) then
    raise exception 'Draw a new signature' using errcode='J1202';
  end if;
  signer:=private.maintenance_name(actor);
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(entry.id,'release',actor,signer,'technician') returning id into action_id;
  insert into private.maintenance_versions(id,entry_id,action_id,version,detail,fields,requested_by,decision,signature)
    values(revision,entry.id,action_id,1,btrim(inspection_type),
      jsonb_build_object('executionDate',released_on,'station',btrim(station),'work',work.id,
        'versions',expected_versions,'signoff','local_release'),actor,'original',
      jsonb_build_object('signer',actor,'name',signer,'role','technician','signed_at',clock_timestamp(),
        'version',revision,'points',strokes,'license',credential.details->>'number',
        'credential',jsonb_build_object('record',credential.id,'revision',credential.revision,
          'type',credential.details->>'licenseType','authority',credential.details->>'authority',
          'number',credential.details->>'number','issued',credential.issued,'expires',credential.expires)));
  return revision;
end;
$$;

create function public.maintenance_release_options(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_release_options(report_id)
$$;
create function public.sign_maintenance_release(report_id uuid, expected_versions uuid[], work_id uuid,
  inspection_type text, station text, released_on date, license_id uuid, license_revision uuid, strokes jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.sign_maintenance_release(report_id,expected_versions,work_id,inspection_type,station,
    released_on,license_id,license_revision,strokes)
$$;
revoke all on function public.maintenance_release_options(uuid), private.maintenance_release_options(uuid),
  public.sign_maintenance_release(uuid,uuid[],uuid,text,text,date,uuid,uuid,jsonb),
  private.sign_maintenance_release(uuid,uuid[],uuid,text,text,date,uuid,uuid,jsonb)
  from public,anon,authenticated,service_role;
do $$
begin
  if to_regclass('auth.local_migrations') is not null then
    grant execute on function public.maintenance_release_options(uuid), private.maintenance_release_options(uuid),
      public.sign_maintenance_release(uuid,uuid[],uuid,text,text,date,uuid,uuid,jsonb),
      private.sign_maintenance_release(uuid,uuid[],uuid,text,text,date,uuid,uuid,jsonb) to authenticated;
  end if;
end;
$$;

create or replace function private.maintenance_logbooks(plane_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with scope as materialized (
    select s.*,s.technician and exists(select from private.release_licenses(s.plane)) as authorized
    from private.maintenance_scope() s where plane_id is null or plane=plane_id
  ), visible as (
    select e.*,s.manager,s.pilot,s.technician,s.authorized from scope s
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
    'released',f.released,'releaseAuthorized',e.authorized,
    'releaseWork',case when e.authorized and f.closed and not f.released then private.release_work(e.id) end,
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
    select bool_or(kind='release') released, bool_or(kind='void') voided, bool_or(kind in ('defer','corrective')) closed,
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

-- Release records remain read-only even for the original signer.
create or replace function private.request_maintenance_correction(report_id uuid, expected_version uuid,
  expected_action bigint, proposed_detail text, change_reason text, strokes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  entry private.maintenance_entries:=private.lock_correction(report_id,false);
  a private.maintenance_actions;
  base private.maintenance_versions;
  proposal uuid:=gen_random_uuid();
  evidence jsonb;
begin
  select v.* into base from private.maintenance_current c join private.maintenance_versions v on v.id=c.version_id
    where c.entry_id=entry.id and c.version_id=expected_version and c.kind not in ('report','void')
      and v.signature is not null;
  if not found or expected_action is distinct from (select max(id) from private.maintenance_actions where entry_id=entry.id)
    or exists (select from private.maintenance_versions where entry_id=entry.id and decision='pending')
    then raise serialization_failure; end if;
  select * into strict a from private.maintenance_actions where id=base.action_id;
  if a.kind='release' or a.actor_id<>auth.uid() or exists (select from private.maintenance_actions where entry_id=entry.id and kind='void')
    then raise insufficient_privilege; end if;
  proposed_detail:=btrim(proposed_detail);
  change_reason:=btrim(change_reason);
  if coalesce(length(proposed_detail),0) not between 1 and 12000 or proposed_detail !~ '[^[:space:]]'
    or coalesce(length(change_reason),0) not between 1 and 2000 or change_reason !~ '[^[:space:]]'
    or proposed_detail=btrim(base.detail) then raise invalid_parameter_value; end if;
  evidence:=private.correction_signature(entry.aircraft_id,a.actor_id,a.acting_role,base.signature,proposal,strokes);
  insert into private.maintenance_versions(id,entry_id,action_id,version,correction_base,detail,fields,
      category,due_date,signature,requested_by,editor_name,decision,reason)
    values(proposal,entry.id,a.id,base.version+1,base.id,proposed_detail,base.fields,
      base.category,base.due_date,evidence,auth.uid(),evidence->>'name','pending',change_reason);
  insert into private.maintenance_retained_files(version_id,file_id)
    select proposal,file_id from private.maintenance_file_versions where version_id=base.id;
  return proposal;
end;
$$;
