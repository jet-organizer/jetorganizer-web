-- JET-82. Account vendor names only. No financial or contact data is exposed.
create table private.repair_vendors (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  company text not null check (length(btrim(company)) between 1 and 160 and company !~ '[[:cntrl:]]')
);
create index repair_vendors_account on private.repair_vendors(account_id,company);
alter table private.maintenance_deliveries drop constraint maintenance_deliveries_outcome_check,
  add constraint maintenance_deliveries_outcome_check check (outcome in ('sent','failed','simulated','unconfirmed'));

create table private.maintenance_repairs (
  request_id uuid primary key,
  entry_id uuid not null references private.maintenance_entries(id),
  version_id uuid not null references private.maintenance_versions(id),
  revision_number bigint not null,
  actor_id uuid not null,
  actor_name text not null,
  vendor_id uuid not null,
  company text not null,
  recipient text not null check (length(recipient) between 3 and 254 and recipient !~ '[[:space:],;<>[:cntrl:]]'),
  attempted_at timestamptz not null default clock_timestamp()
);
create index maintenance_repairs_entry on private.maintenance_repairs(entry_id,attempted_at desc);
create index maintenance_repairs_version on private.maintenance_repairs(version_id);
create trigger keep_maintenance_repairs before update or delete on private.maintenance_repairs
  for each row execute function private.keep_maintenance_evidence();

-- Access state is separate from the immutable request. Never store the link or code in the database.
create table private.repair_access (
  request_id uuid primary key references private.maintenance_repairs(request_id),
  link_hash text not null unique check (link_hash ~ '^[0-9a-f]{64}$'),
  proof_hash text not null check (proof_hash ~ '^[0-9a-f]{64}$'),
  failures integer not null default 0 check (failures between 0 and 5)
);
alter table private.repair_vendors enable row level security;
alter table private.maintenance_repairs enable row level security;
alter table private.repair_access enable row level security;
revoke all on private.repair_vendors,private.maintenance_repairs,private.repair_access
  from public,anon,authenticated,service_role;

-- Match the Bubble menu: Open (including MWI) or an unresolved DMI.
-- This projection is the entire recipient-facing data allowlist.
create function private.repair_report(report_id uuid, member uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('revision',v.revision,'number',v.number,'report',jsonb_build_object(
    'registration',e.aircraft_snapshot->>'registration','folio',e.folio,'date',e.write_up,
    'station',coalesce(r.report_station,e.station),'detail',r.detail,
    'ata',concat_ws('-',nullif(r.fields->>'chapter',''),nullif(r.fields->>'section',''))))
  from private.maintenance_entries e
  join private.maintenance_current r on r.entry_id=e.id and r.kind='report'
  cross join lateral (select * from private.maintenance_publications(report_id,member) order by number desc limit 1) v
  cross join lateral (
    select bool_or(kind='void') voided, bool_or(kind in ('defer','corrective')) closed,
      max(action_id) filter (where kind='defer') deferred,
      max(action_id) filter (where kind='resolve_dmi') resolved
    from private.maintenance_current where entry_id=e.id
  ) f
  where e.id=report_id and not f.voided and (not f.closed or f.deferred>coalesce(f.resolved,0))
$$;

create function private.maintenance_repair_summary()
returns jsonb language sql stable security definer set search_path = '' as $$
  -- Keep history reachable after an edit, without labeling the new text as sent.
  select coalesce(jsonb_object_agg(last.entry_id,coalesce(last.sent_version=(
    select revision from private.maintenance_print_versions(last.entry_id) order by number desc limit 1
  ),false)),'{}'::jsonb) from (
    select t.entry_id,(array_agg(t.version_id order by t.attempted_at desc,t.request_id)
      filter (where d.outcome in ('sent','simulated')))[1] sent_version
    from private.maintenance_repairs t join private.maintenance_entries e on e.id=t.entry_id
    join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
    left join private.maintenance_deliveries d on d.request_id=t.request_id and d.kind='repair'
    group by t.entry_id
  ) last
$$;
create function public.maintenance_repair_summary()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_repair_summary()
$$;

create function private.maintenance_repair_preview(report_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('current',private.repair_report(e.id,auth.uid()),
    'vendors',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',v.company) order by v.company,v.id)
      from private.repair_vendors v where v.account_id=e.account_id),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',t.request_id,'number',t.revision_number,
      'actor',t.actor_name,'vendor',t.company,'email',t.recipient,'at',t.attempted_at,
      'outcome',coalesce(d.outcome,case when t.attempted_at<now()-interval '2 minutes'
        then 'unconfirmed' else 'sending' end)) order by t.attempted_at desc,t.request_id)
      from private.maintenance_repairs t left join private.maintenance_deliveries d
        on d.request_id=t.request_id and d.kind='repair' where t.entry_id=e.id),'[]'::jsonb))
  from private.maintenance_entries e join private.maintenance_scope() s
    on s.plane=e.aircraft_id and s.tenant=e.account_id where e.id=report_id
$$;
create function public.maintenance_repair_preview(report_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_repair_preview(report_id)
$$;

create function private.reserve_repair(report_id uuid,member uuid,request_key uuid,revision uuid,
  vendor uuid,company_name text,email text,previous uuid,link_digest text,proof_digest text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  ctx jsonb;
  prior private.maintenance_repairs;
begin
  if to_regclass('auth.local_migrations') is not null and member is distinct from auth.uid() then return false; end if;
  perform 1 from private.maintenance_entries e join private.repair_vendors v on v.account_id=e.account_id
    where e.id=report_id and v.id=vendor and v.company=company_name for update of e for share of v;
  if not found then return false; end if;
  ctx:=private.repair_report(report_id,member);
  if ctx is null or (ctx->>'revision')::uuid is distinct from revision then return false; end if;
  select * into prior from private.maintenance_repairs t where t.entry_id=report_id
    order by t.attempted_at desc,t.request_id limit 1;
  if prior.request_id is distinct from previous or (prior.attempted_at>=now()-interval '2 minutes'
    and not exists(select from private.maintenance_deliveries d where d.request_id=prior.request_id and d.kind='repair'))
    then return false; end if;
  insert into private.maintenance_repairs(request_id,entry_id,version_id,revision_number,actor_id,actor_name,vendor_id,company,recipient)
    select request_key,report_id,reserve_repair.revision,(ctx->>'number')::bigint,member,coalesce(nullif(u.full_name,''),'Account user'),
      vendor,company_name,reserve_repair.email from public.users u where u.id=member on conflict do nothing;
  if not found then return false; end if;
  insert into private.repair_access(request_id,link_hash,proof_hash) values(request_key,link_digest,proof_digest);
  return true;
end;
$$;
create function public.reserve_repair(report_id uuid,member uuid,request_key uuid,revision uuid,
  vendor uuid,company_name text,email text,previous uuid,link_digest text,proof_digest text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.reserve_repair(report_id,member,request_key,revision,vendor,company_name,email,previous,link_digest,proof_digest)
$$;

create function private.finish_repair(request_key uuid,result text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  local_test boolean:=to_regclass('auth.local_migrations') is not null;
begin
  if (local_test and result not in ('simulated','failed')) or (not local_test and result='simulated')
    then return false; end if;
  insert into private.maintenance_deliveries(request_id,version_id,kind,vendor,recipient,actor_id,attempted_at,outcome)
    select t.request_id,t.version_id,'repair',t.company,t.recipient,t.actor_id,t.attempted_at,result
    from private.maintenance_repairs t where t.request_id=request_key and (not local_test or t.actor_id=auth.uid())
    on conflict do nothing;
  return found;
end;
$$;
create function public.finish_repair(request_key uuid,result text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.finish_repair(request_key,result)
$$;

create function private.read_repair(link_digest text,proof_digest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  access_row private.repair_access;
  attempt private.maintenance_repairs;
  ctx jsonb;
begin
  select * into access_row from private.repair_access where link_hash=link_digest for update;
  if not found or access_row.failures>=5 then return null; end if;
  if access_row.proof_hash is distinct from proof_digest then
    update private.repair_access set failures=failures+1 where request_id=access_row.request_id;
    return null;
  end if;
  select t.* into attempt from private.maintenance_repairs t join private.maintenance_deliveries d using(request_id)
    where t.request_id=access_row.request_id and t.attempted_at>now()-interval '72 hours'
      and d.kind='repair' and d.outcome=case when to_regclass('auth.local_migrations') is null then 'sent' else 'simulated' end
      and exists(select from private.repair_vendors v join private.maintenance_entries e on e.account_id=v.account_id
        where e.id=t.entry_id and v.id=t.vendor_id and v.company=t.company)
      and not exists(select from private.maintenance_repairs newer join private.maintenance_deliveries nd using(request_id)
        where newer.entry_id=t.entry_id and (newer.attempted_at,newer.request_id)>(t.attempted_at,t.request_id)
          and nd.kind='repair' and nd.outcome in ('sent','simulated'));
  if not found then return null; end if;
  ctx:=private.repair_report(attempt.entry_id,attempt.actor_id);
  if ctx->>'revision'=attempt.version_id::text then return ctx->'report'; end if;
  return null;
end;
$$;
create function public.read_repair(link_digest text,proof_digest text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.read_repair(link_digest,proof_digest)
$$;

revoke all on function private.repair_report(uuid,uuid),private.maintenance_repair_preview(uuid),public.maintenance_repair_preview(uuid),
  private.maintenance_repair_summary(),public.maintenance_repair_summary()
  from public,anon,authenticated,service_role;
grant execute on function private.maintenance_repair_preview(uuid),public.maintenance_repair_preview(uuid),
  private.maintenance_repair_summary(),public.maintenance_repair_summary() to authenticated;
do $$
declare
  fn regprocedure;
begin
  foreach fn in array array[
    'private.reserve_repair(uuid,uuid,uuid,uuid,uuid,text,text,uuid,text,text)'::regprocedure,
    'public.reserve_repair(uuid,uuid,uuid,uuid,uuid,text,text,uuid,text,text)'::regprocedure,
    'private.finish_repair(uuid,text)'::regprocedure,'public.finish_repair(uuid,text)'::regprocedure,
    'private.read_repair(text,text)'::regprocedure,'public.read_repair(text,text)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',fn);
    execute format('grant execute on function %s to service_role',fn);
    if to_regclass('auth.local_migrations') is not null then
      execute format('grant execute on function %s to authenticated',fn);
    end if;
  end loop;
end;
$$;
