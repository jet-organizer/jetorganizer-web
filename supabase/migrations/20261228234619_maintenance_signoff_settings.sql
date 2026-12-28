-- JET-12. No account is enrolled by this migration. Only the two maintenance
-- license types are editable here. Preserve any other operator-provisioned rows.
create table private.maintenance_signoff_history (
  account_id uuid not null references public.accounts(id) on delete cascade,
  revision integer not null check (revision > 0),
  changed_at timestamptz not null default clock_timestamp(),
  actor_id uuid not null,
  actor_name text not null,
  previous jsonb not null,
  current_policy jsonb not null,
  primary key (account_id, revision)
);
alter table private.maintenance_signoff_history enable row level security;
revoke all on private.maintenance_signoff_history from public, anon, authenticated, service_role;

-- Settings depends on account roles, independently of Users directory visibility.
create function private.signoff_settings_access()
returns table (tenant uuid, editable boolean)
language sql stable set search_path = '' as $$
  select (actor->>'account')::uuid, bool_or(r.role_code='superadmin')
  from private.directory_access() actor
  join public.user_roles r on r.user_id=auth.uid() and r.role_code in ('admin','superadmin')
  where actor->>'type'='account' and actor->>'account' is not null
  group by actor->>'account'
$$;

create function private.signoff_policy_rows(tenant uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('type',license_type,'operation',operation)
    order by license_type,operation),'[]')
  from private.maintenance_signoff_policy where account_id=tenant
$$;

create function private.maintenance_signoff_settings(before_revision integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'account',a.id,'name',a.account_name,'editable',s.editable,
    'policy',private.signoff_policy_rows(a.id),
    'revision',coalesce((select max(revision) from private.maintenance_signoff_history
      where account_id=a.id),0),
    'history',coalesce((
      select jsonb_agg(jsonb_build_object('revision',h.revision,'at',h.changed_at,
        'actor',h.actor_name,'previous',h.previous,'policy',h.current_policy) order by h.revision desc)
      from (select * from private.maintenance_signoff_history
        where account_id=a.id and (before_revision is null or revision < before_revision)
        order by revision desc limit 10) h
    ),'[]'))
  from private.signoff_settings_access() s join public.accounts a on a.id=s.tenant
$$;

create function private.save_maintenance_signoff_settings(expected_account uuid, expected_revision integer, selections jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  tenant_id uuid;
  latest integer;
  prior jsonb;
  updated jsonb;
begin
  select tenant into tenant_id from private.signoff_settings_access() where editable;
  if tenant_id is null or tenant_id is distinct from expected_account then raise insufficient_privilege; end if;

  if jsonb_typeof(selections) is distinct from 'array' or jsonb_array_length(selections)>6 then
    raise invalid_parameter_value;
  end if;
  if exists (
    select from jsonb_array_elements(selections) item
    where (item->>'type' in ('A&P','Avionics')
      and item->>'operation' in ('corrective','watch','resolve_watch')
      and item=jsonb_build_object('type',item->>'type','operation',item->>'operation')) is not true
  ) or (select count(distinct item) from jsonb_array_elements(selections) item) <> jsonb_array_length(selections)
    then raise invalid_parameter_value; end if;

  -- Serialize even the first edit, when there are no policy or history rows to lock.
  perform from public.accounts where id=tenant_id for no key update;
  if not exists (select from private.signoff_settings_access() where tenant=tenant_id and editable)
    then raise insufficient_privilege; end if;
  select coalesce(max(revision),0) into latest from private.maintenance_signoff_history where account_id=tenant_id;
  if expected_revision is distinct from latest then raise serialization_failure; end if;
  prior:=private.signoff_policy_rows(tenant_id);

  delete from private.maintenance_signoff_policy p
    where p.account_id=tenant_id and p.license_type in ('A&P','Avionics')
      and not exists (select from jsonb_array_elements(selections) item
        where item->>'type'=p.license_type and item->>'operation'=p.operation);
  insert into private.maintenance_signoff_policy(account_id,operation,license_type)
    select tenant_id,item->>'operation',item->>'type' from jsonb_array_elements(selections) item
    on conflict do nothing;

  updated:=private.signoff_policy_rows(tenant_id);
  if prior is distinct from updated then
    insert into private.maintenance_signoff_history(account_id,revision,actor_id,actor_name,previous,current_policy)
      values(tenant_id,latest+1,auth.uid(),private.maintenance_name(auth.uid()),prior,updated);
  end if;
  return private.maintenance_signoff_settings(null);
end;
$$;

create function public.maintenance_signoff_settings(before_revision integer default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.maintenance_signoff_settings(before_revision)
$$;
create function public.save_maintenance_signoff_settings(expected_account uuid, expected_revision integer, selections jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_maintenance_signoff_settings(expected_account,expected_revision,selections)
$$;

revoke all on function private.signoff_settings_access(),private.signoff_policy_rows(uuid),
  private.maintenance_signoff_settings(integer),public.maintenance_signoff_settings(integer),
  private.save_maintenance_signoff_settings(uuid,integer,jsonb),public.save_maintenance_signoff_settings(uuid,integer,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function private.maintenance_signoff_settings(integer),public.maintenance_signoff_settings(integer),
  private.save_maintenance_signoff_settings(uuid,integer,jsonb),public.save_maintenance_signoff_settings(uuid,integer,jsonb)
  to authenticated;
