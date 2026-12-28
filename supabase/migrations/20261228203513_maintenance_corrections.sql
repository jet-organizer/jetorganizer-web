-- JET-12. A correction revises one signed narrative in place in the action sequence.
alter table private.maintenance_versions
  add column correction_base uuid references private.maintenance_versions(id),
  add column reviewer_name text;
create index maintenance_correction_base on private.maintenance_versions(correction_base)
  where correction_base is not null;

create function private.maintenance_name(member uuid) returns text
language sql stable set search_path = '' as $$
  select coalesce(nullif(full_name,''),nullif(concat_ws(' ',first_name,last_name),''),'Account user')
    from public.users where id=member
$$;

-- Existing authority only. Match the prior signer, role-specific assignment and license.
-- No credential can be chosen or supplied by the browser. Ambiguous matches fail closed.
create function private.correction_license(plane_id uuid, actor uuid, role_name text, evidence jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select (jsonb_agg(jsonb_build_object('record',r.id,'revision',r.revision,'number',r.details->>'number',
    'type',r.details->>'licenseType','authority',r.details->>'authority','expires',r.expires))->0)
  from private.crew_records r
  where r.member=actor and r.kind='license' and r.details->>'number'=evidence->>'license'
    and private.maintenance_signed(evidence,actor)
    and (evidence->>'role' is null or evidence->>'role'=role_name)
    and r.issued <= (now() at time zone 'UTC')::date
    and (r.expires is null or r.expires >= (now() at time zone 'UTC')::date)
    and (evidence->'credential' is null or (
      evidence#>>'{credential,record}'=r.id::text and evidence#>>'{credential,type}'=r.details->>'licenseType'
      and evidence#>>'{credential,authority}'=r.details->>'authority'))
    and exists (select from private.maintenance_scope(actor) s where s.plane=plane_id and
      case role_name when 'technician' then s.technician when 'pilot' then s.pilot else false end)
  having count(*)=1
$$;

-- Compare coordinates independently of stroke breaks and any other client metadata.
create function private.maintenance_path(points jsonb) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_agg(jsonb_build_array(p->'x',p->'y') order by i)
    from jsonb_array_elements(points) with ordinality t(p,i)
$$;

create function private.correction_signature(plane_id uuid, actor uuid, role_name text, original jsonb,
  proposal uuid, strokes jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare
  credential jsonb;
  path jsonb;
begin
  if actor is distinct from auth.uid() or actor is null then raise insufficient_privilege; end if;
  credential:=private.correction_license(plane_id,actor,role_name,original);
  if credential is null then raise insufficient_privilege; end if;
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
  return jsonb_build_object('signer',actor,'name',private.maintenance_name(actor),'role',role_name,
    'license',credential->>'number','credential',credential,'signed_at',clock_timestamp(),
    'proposal',proposal,'points',strokes);
end;
$$;

create index maintenance_primary_signer on private.maintenance_versions ((signature->>'signer'));
create index maintenance_inspector on private.maintenance_versions ((inspector_signature->>'signer'));

-- All mutations acquire the same entry lock, then recheck scope and the current action chain.
create function private.lock_correction(report_id uuid, require_manager boolean)
returns private.maintenance_entries language plpgsql set search_path = '' as $$
declare
  entry private.maintenance_entries;
begin
  select e.* into entry from private.maintenance_entries e
    join private.maintenance_scope() s on s.tenant=e.account_id and s.plane=e.aircraft_id
    where e.id=report_id and (not require_manager or s.manager) for update of e;
  if not found or auth.uid() is null or not exists (
    select from private.maintenance_scope() s where s.tenant=entry.account_id and s.plane=entry.aircraft_id
      and (not require_manager or s.manager)
  ) then raise insufficient_privilege; end if;
  return entry;
end;
$$;

create function private.correction_current(v private.maintenance_versions)
returns boolean language sql stable set search_path = '' as $$
  select v.base_action=(select max(id) from private.maintenance_actions where entry_id=v.entry_id)
    and exists (select from private.maintenance_current c where c.action_id=v.action_id and c.version_id=v.correction_base)
    and not exists (select from private.maintenance_actions where entry_id=v.entry_id and kind='void')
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
    if new.correction_base is not null then
      if prior.id<>new.correction_base or action.kind in ('report','void') or prior.signature is null
        or new.requested_by<>action.actor_id or new.detail=prior.detail
        or new.fields<>prior.fields or new.category is distinct from prior.category
        or new.due_date is distinct from prior.due_date
        or new.signature->>'proposal' is distinct from new.id::text
        or (prior.inspector_signature is null and new.inspector_signature is not null)
        then raise check_violation; end if;
      if new.signature->'credential' is distinct from
        private.correction_license(plane_id,action.actor_id,action.acting_role,prior.signature)
        then raise insufficient_privilege; end if;
      if new.inspector_signature is not null then
        signer:=(prior.inspector_signature->>'signer')::uuid;
        if auth.uid() is distinct from signer and new.decision='pending' then raise insufficient_privilege; end if;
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

create function private.request_maintenance_correction(report_id uuid, expected_version uuid,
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
  if a.actor_id<>auth.uid() or exists (select from private.maintenance_actions where entry_id=entry.id and kind='void')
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

create function private.inspect_maintenance_correction(report_id uuid, proposal_id uuid, strokes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  entry private.maintenance_entries:=private.lock_correction(report_id,false);
  p private.maintenance_versions;
  original jsonb;
  evidence jsonb;
begin
  select * into p from private.maintenance_versions where id=proposal_id and entry_id=entry.id
    and decision='pending' and correction_base is not null and inspector_signature is null;
  if not found or not private.correction_current(p) then raise serialization_failure; end if;
  select inspector_signature into original from private.maintenance_versions where id=p.correction_base;
  evidence:=private.correction_signature(entry.aircraft_id,(original->>'signer')::uuid,'technician',original,p.id,strokes);
  update private.maintenance_versions set inspector_signature=evidence where id=p.id;
  return p.id;
end;
$$;

create function private.review_maintenance_correction(report_id uuid, proposal_id uuid,
  approve boolean, rejection_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  entry private.maintenance_entries:=private.lock_correction(report_id,true);
  p private.maintenance_versions;
begin
  select * into p from private.maintenance_versions where id=proposal_id and entry_id=entry.id
    and decision='pending' and correction_base is not null;
  if not found then raise serialization_failure; end if;
  if p.requested_by=auth.uid() then raise insufficient_privilege; end if;
  rejection_reason:=btrim(rejection_reason);
  if approve is null or (approve and rejection_reason is not null) or (not approve and
    (coalesce(length(rejection_reason),0) not between 1 and 2000 or rejection_reason !~ '[^[:space:]]'))
    then raise invalid_parameter_value; end if;
  -- Stale or ineligible proposals can still be rejected with a reason to clear the queue.
  if approve and not private.correction_current(p) then raise serialization_failure; end if;
  update private.maintenance_versions set decision=case when approve then 'approved' else 'rejected' end,
    rejection=rejection_reason where id=p.id;
  return p.id;
end;
$$;

-- Never send strokes, raw credentials or unpublished proposals to the general list.
create function private.maintenance_corrections(report_id uuid)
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

create function public.maintenance_corrections(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_corrections(report_id)
$$;

create function public.request_maintenance_correction(report_id uuid, expected_version uuid,
  expected_action bigint, proposed_detail text, change_reason text, strokes jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.request_maintenance_correction(report_id,expected_version,expected_action,proposed_detail,change_reason,strokes)
$$;

create function public.inspect_maintenance_correction(report_id uuid, proposal_id uuid, strokes jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.inspect_maintenance_correction(report_id,proposal_id,strokes)
$$;

create function public.review_maintenance_correction(report_id uuid, proposal_id uuid, approve boolean, rejection_reason text)
returns uuid language sql security invoker set search_path = '' as $$
  select private.review_maintenance_correction(report_id,proposal_id,approve,rejection_reason)
$$;

revoke all on function
  private.maintenance_name(uuid),
  private.correction_license(uuid,uuid,text,jsonb),
  private.maintenance_path(jsonb),
  private.correction_signature(uuid,uuid,text,jsonb,uuid,jsonb),
  private.lock_correction(uuid,boolean),
  private.correction_current(private.maintenance_versions),
  private.maintenance_corrections(uuid),
  public.maintenance_corrections(uuid),
  private.request_maintenance_correction(uuid,uuid,bigint,text,text,jsonb),
  public.request_maintenance_correction(uuid,uuid,bigint,text,text,jsonb),
  private.inspect_maintenance_correction(uuid,uuid,jsonb),
  public.inspect_maintenance_correction(uuid,uuid,jsonb),
  private.review_maintenance_correction(uuid,uuid,boolean,text),
  public.review_maintenance_correction(uuid,uuid,boolean,text)
  from public,anon,authenticated,service_role;
grant execute on function
  private.maintenance_corrections(uuid),
  public.maintenance_corrections(uuid),
  private.request_maintenance_correction(uuid,uuid,bigint,text,text,jsonb),
  public.request_maintenance_correction(uuid,uuid,bigint,text,text,jsonb),
  private.inspect_maintenance_correction(uuid,uuid,jsonb),
  public.inspect_maintenance_correction(uuid,uuid,jsonb),
  private.review_maintenance_correction(uuid,uuid,boolean,text),
  public.review_maintenance_correction(uuid,uuid,boolean,text)
  to authenticated;
