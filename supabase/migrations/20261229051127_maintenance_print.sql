-- JET-42. A print revision is a published change to the whole folio, not a proposal.
-- base_action is captured under the entry lock. An approval is valid only while
-- that action is still the latest, even when correcting an earlier action.
create function private.maintenance_print_versions(report_id uuid)
returns table (revision uuid, action_id bigint, number bigint, published timestamptz, kind text, decision text)
language sql stable set search_path = '' as $$
  select v.id,a.id,row_number() over (order by v.base_action,
    case v.decision when 'original' then 0 when 'edited' then 1 else 2 end,
    v.reviewed_at,v.version,v.id),coalesce(v.reviewed_at,v.requested_at),a.kind,v.decision
  from private.maintenance_entries e
  join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
  join private.maintenance_actions a on a.entry_id=e.id
  join private.maintenance_versions v on v.action_id=a.id and v.entry_id=e.id
  where e.id=report_id and auth.uid() is not null and v.decision in ('original','edited','approved')
$$;

-- Render a monochrome print mask. Never return pad coordinates, stroke order or credential record IDs.
create function private.maintenance_print_signature(evidence jsonb)
returns jsonb language plpgsql immutable strict set search_path = '' as $$
declare
  ink bytea:=decode(repeat('00',3000),'hex');
  point jsonb;
  x integer; y integer; last_x integer; last_y integer; steps integer;
begin
  for point in select value from jsonb_array_elements(evidence->'points') loop
    x:=least(299,greatest(0,round((point->>'x')::numeric/2)))::integer;
    y:=least(79,greatest(0,round((point->>'y')::numeric/2)))::integer;
    if last_x is not null and not (point ? 'start') then
      steps:=greatest(abs(x-last_x),abs(y-last_y),1);
      for i in 0..steps loop
        ink:=set_bit(ink,300*round(last_y+(y-last_y)*i::float8/steps)::integer+
          round(last_x+(x-last_x)*i::float8/steps)::integer,1);
      end loop;
    end if;
    last_x:=x;
    last_y:=y;
  end loop;
  return jsonb_build_object('name',evidence->>'name','role',evidence->>'role','license',evidence->>'license',
    'type',evidence#>>'{credential,type}','authority',evidence#>>'{credential,authority}',
    'signedAt',evidence->>'signed_at','mask',encode(ink,'base64'));
end;
$$;
revoke all on function private.maintenance_print_versions(uuid),private.maintenance_print_signature(jsonb)
  from public,anon,authenticated,service_role;

create function private.maintenance_print_history(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',revision,'number',number,'date',published,
    'kind',kind,'decision',decision) order by number desc),'[]'::jsonb)
  from private.maintenance_print_versions(report_id)
$$;

create function private.maintenance_document(report_id uuid, print_revision uuid)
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
      'signature',private.maintenance_print_signature(v.signature),
      'inspector',private.maintenance_print_signature(v.inspector_signature),
      'files',array(select f->>'name' from jsonb_array_elements(private.maintenance_file_metadata(v.id)) f),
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

create function public.maintenance_print_history(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_print_history(report_id)
$$;
create function public.maintenance_document(report_id uuid, print_revision uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_document(report_id,print_revision)
$$;
revoke all on function public.maintenance_print_history(uuid),private.maintenance_print_history(uuid),
  public.maintenance_document(uuid,uuid),private.maintenance_document(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.maintenance_print_history(uuid),private.maintenance_print_history(uuid),
  public.maintenance_document(uuid,uuid),private.maintenance_document(uuid,uuid) to authenticated;
