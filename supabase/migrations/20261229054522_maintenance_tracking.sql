-- JET-46. Reserve before contacting the provider. The existing delivery ledger
-- only stores terminal results, so neither table ever needs an update.
alter table private.maintenance_deliveries drop constraint maintenance_deliveries_outcome_check,
  add constraint maintenance_deliveries_outcome_check check (
    outcome in ('sent','failed') or (kind='tracking' and outcome in ('simulated','unconfirmed')));

create table private.maintenance_tracking_attempts (
  request_id uuid primary key,
  entry_id uuid not null references private.maintenance_entries(id),
  version_id uuid not null references private.maintenance_versions(id),
  revision_number bigint not null,
  actor_id uuid not null,
  actor_name text not null,
  recipient text not null,
  cc text,
  attempted_at timestamptz not null default clock_timestamp()
);
create index maintenance_tracking_entry on private.maintenance_tracking_attempts(entry_id,attempted_at desc);
create index maintenance_tracking_version on private.maintenance_tracking_attempts(version_id);
alter table private.maintenance_tracking_attempts enable row level security;
revoke all on private.maintenance_tracking_attempts from public,anon,authenticated,service_role;
create trigger keep_tracking_attempts before update or delete on private.maintenance_tracking_attempts
  for each row execute function private.keep_maintenance_evidence();

-- Share the print ordering with the server-only reservation, which has no end-user JWT.
create function private.maintenance_publications(report_id uuid, member uuid)
returns table (revision uuid, action_id bigint, number bigint, published timestamptz, kind text, decision text)
language sql stable set search_path = '' as $$
  select v.id,a.id,row_number() over (order by v.base_action,
    case v.decision when 'original' then 0 when 'edited' then 1 else 2 end,
    v.reviewed_at,v.version,v.id),coalesce(v.reviewed_at,v.requested_at),a.kind,v.decision
  from private.maintenance_entries e
  join private.maintenance_scope(member) s on s.plane=e.aircraft_id and s.tenant=e.account_id
  join private.maintenance_actions a on a.entry_id=e.id
  join private.maintenance_versions v on v.action_id=a.id and v.entry_id=e.id
  where e.id=report_id and member is not null and v.decision in ('original','edited','approved')
$$;
create or replace function private.maintenance_print_versions(report_id uuid)
returns table (revision uuid, action_id bigint, number bigint, published timestamptz, kind text, decision text)
language sql stable set search_path = '' as $$
  select * from private.maintenance_publications(report_id, auth.uid())
$$;

create function private.maintenance_tracking_context(report_id uuid, member uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('revision',v.revision,'number',v.number,
    'to',btrim(a.maintenance_email),'cc',case when lower(btrim(a.additional_maintenance_email))<>lower(btrim(a.maintenance_email))
      then nullif(btrim(a.additional_maintenance_email),'') end,
    'actor',coalesce(nullif(u.full_name,''),'Account user'),
    'history',coalesce((select jsonb_agg(jsonb_build_object(
      'id',t.request_id,'version',t.revision_number,'actor',t.actor_name,'at',t.attempted_at,
      'to',t.recipient,'cc',t.cc,'outcome',coalesce(d.outcome,
        case when t.attempted_at < now()-interval '2 minutes' then 'unconfirmed' else 'sending' end))
      order by t.attempted_at desc,t.request_id)
      from private.maintenance_tracking_attempts t
      left join private.maintenance_deliveries d on d.request_id=t.request_id
      where t.entry_id=e.id),'[]'::jsonb))
  from private.maintenance_entries e
  join public.aircraft a on a.id=e.aircraft_id and a.account_id=e.account_id
  join public.users u on u.id=member
  join private.maintenance_scope(member) s on s.plane=a.id and s.tenant=e.account_id
  cross join lateral (select * from private.maintenance_publications(report_id,member) order by number desc limit 1) v
  where e.id=report_id and (s.manager or s.technician)
    and not exists(select from private.maintenance_actions x where x.entry_id=e.id and x.kind='void')
$$;

create function private.maintenance_tracking_preview(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.maintenance_tracking_context(report_id,auth.uid()) - 'actor'
$$;
create function public.maintenance_tracking_preview(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_tracking_preview(report_id)
$$;

create function private.reserve_maintenance_tracking(report_id uuid, member uuid, request_key uuid,
  revision uuid, recipient text, copy_to text, previous uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  ctx jsonb;
begin
  if to_regclass('auth.local_migrations') is not null and member is distinct from auth.uid() then return false; end if;
  perform 1 from private.maintenance_entries e join public.aircraft a on a.id=e.aircraft_id
    where e.id=report_id for update of e for share of a;
  ctx:=private.maintenance_tracking_context(report_id,member);
  if ctx is null or (ctx->>'revision')::uuid is distinct from revision
    or ctx->>'to' is distinct from recipient or ctx->>'cc' is distinct from copy_to
    or (ctx#>>'{history,0,id}')::uuid is distinct from previous
    or ctx#>>'{history,0,outcome}'='sending' then return false; end if;
  insert into private.maintenance_tracking_attempts(request_id,entry_id,version_id,revision_number,
    actor_id,actor_name,recipient,cc)
    values(request_key,report_id,revision,(ctx->>'number')::bigint,member,ctx->>'actor',recipient,copy_to)
    on conflict do nothing;
  return found;
end;
$$;
create function public.reserve_maintenance_tracking(report_id uuid, member uuid, request_key uuid,
  revision uuid, recipient text, copy_to text, previous uuid)
returns boolean language sql security invoker set search_path = '' as $$
  select private.reserve_maintenance_tracking(report_id,member,request_key,revision,recipient,copy_to,previous)
$$;

create function private.finish_maintenance_tracking(request_key uuid,result text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  local_test boolean:=to_regclass('auth.local_migrations') is not null;
begin
  if (local_test and result not in ('simulated','failed')) or (not local_test and result='simulated')
    then return false; end if;
  insert into private.maintenance_deliveries(request_id,version_id,kind,recipient,actor_id,attempted_at,outcome)
    select t.request_id,t.version_id,'tracking',t.recipient,t.actor_id,t.attempted_at,result
    from private.maintenance_tracking_attempts t
    where t.request_id=request_key and (not local_test or t.actor_id=auth.uid())
    on conflict do nothing;
  return found;
end;
$$;
create function public.finish_maintenance_tracking(request_key uuid,result text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.finish_maintenance_tracking(request_key,result)
$$;

revoke all on function private.maintenance_publications(uuid,uuid),private.maintenance_tracking_context(uuid,uuid),
  private.maintenance_tracking_preview(uuid),public.maintenance_tracking_preview(uuid),
  private.reserve_maintenance_tracking(uuid,uuid,uuid,uuid,text,text,uuid),
  public.reserve_maintenance_tracking(uuid,uuid,uuid,uuid,text,text,uuid),
  private.finish_maintenance_tracking(uuid,text),public.finish_maintenance_tracking(uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function private.maintenance_tracking_preview(uuid),public.maintenance_tracking_preview(uuid)
  to authenticated;
grant execute on function private.reserve_maintenance_tracking(uuid,uuid,uuid,uuid,text,text,uuid),
  public.reserve_maintenance_tracking(uuid,uuid,uuid,uuid,text,text,uuid),
  private.finish_maintenance_tracking(uuid,text),public.finish_maintenance_tracking(uuid,text) to service_role;
-- Only the isolated, socket-only test database uses a local actor for simulated sends.
do $$
begin
  if to_regclass('auth.local_migrations') is not null then
    grant execute on function private.reserve_maintenance_tracking(uuid,uuid,uuid,uuid,text,text,uuid),
      public.reserve_maintenance_tracking(uuid,uuid,uuid,uuid,text,text,uuid),
      private.finish_maintenance_tracking(uuid,text),public.finish_maintenance_tracking(uuid,text) to authenticated;
  end if;
end;
$$;
