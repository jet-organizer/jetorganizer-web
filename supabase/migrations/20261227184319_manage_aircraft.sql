-- Keep legacy unassigned records private. New registrations belong to an account.
drop policy aircraft_select_own on public.aircraft;
drop policy aircraft_insert_own on public.aircraft;
drop policy aircraft_insert_without_membership on public.aircraft;
alter table public.aircraft
  drop constraint aircraft_registration_per_user_key,
  add unique (account_id, registration),
  drop constraint aircraft_fuel_unit_check,
  add check (fuel_unit in ('LB','KG','GL')),
  add column revision uuid not null default gen_random_uuid(),
  add column engine_2_total_seconds bigint check (engine_2_total_seconds >= 0),
  add column engine_2_cycles integer check (engine_2_cycles >= 0),
  add column engine_3_total_seconds bigint check (engine_3_total_seconds >= 0),
  add column engine_3_cycles integer check (engine_3_cycles >= 0);

create function private.aircraft_account()
returns uuid language sql stable security definer set search_path = '' as $$
  select (actor->>'account')::uuid
  from private.directory_access() actor
  where actor->>'type' = 'account'
    and (not exists (select from public.user_roles where user_id = auth.uid() and role_code = 'dispatcher')
      or exists (select from public.user_roles where user_id = auth.uid() and role_code = 'pilot'));
$$;

create function private.aircraft_access(include_owners boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'name', a.account_name,
    'canManage', true,
    'owners', case when include_owners then coalesce((
      select jsonb_object_agg(o.id, o.aircraft_owner_name)
      from public.aircraft_owners o where o.account_id = a.id and o.status = 'active'
    ),'{}'::jsonb) end)
  from public.accounts a where a.id = private.aircraft_account();
$$;

create function public.aircraft_access(include_owners boolean default false)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.aircraft_access(include_owners);
$$;

-- Column grants protect identity, initial pricing, logbook settings and counters on edit.
revoke insert on public.aircraft from authenticated;
grant insert (aircraft_type, registration, serial_number, aircraft_owner_id, home_base_airport_id,
  seats, scheduling_color, fuel_unit, fuel_on_board, fuel_unit_price_usd_per_gallon,
  fuel_correction_high, maintenance_email, additional_maintenance_email, maintenance_contract,
  next_maintenance_date, uses_aircraft_logbook, aircraft_logbook_prefix, aircraft_logbook_starting_number,
  maintenance_logbook_prefix, maintenance_logbook_starting_number, time_format, airframe_total_seconds,
  airframe_landings, engine_1_total_seconds, engine_1_cycles, engine_2_total_seconds, engine_2_cycles,
  engine_3_total_seconds, engine_3_cycles, apu_total_seconds, apu_cycles, equipment)
  on public.aircraft to authenticated;
grant update (serial_number, aircraft_owner_id, home_base_airport_id, seats, scheduling_color,
  fuel_on_board, fuel_correction_high, maintenance_email, additional_maintenance_email,
  maintenance_contract, next_maintenance_date, equipment, time_format)
  on public.aircraft to authenticated;
grant delete on public.aircraft to authenticated;

create policy aircraft_read on public.aircraft for select to authenticated
  using (account_id = (select private.aircraft_account()));
create policy aircraft_add on public.aircraft for insert to authenticated
  with check (account_id = (select private.aircraft_account()));
create policy aircraft_edit on public.aircraft for update to authenticated
  using (account_id = (select private.aircraft_account()))
  with check (account_id = (select private.aircraft_account()));
create policy aircraft_delete on public.aircraft for delete to authenticated
  using (account_id = (select private.aircraft_account()));

create function private.prepare_aircraft()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.account_id := private.aircraft_account();
    new.created_by := auth.uid()::text;
    if new.account_id is null then raise insufficient_privilege; end if;
  end if;
  select aircraft_owner_name into new.owner_name from public.aircraft_owners
    where id = new.aircraft_owner_id and account_id = new.account_id and status = 'active'
    for share;
  if not found then raise exception 'Invalid aircraft owner' using errcode = '23503'; end if;
  if not exists (select from public.aircraft_types t where t.aircraft_type = new.aircraft_type
      and (t.engine_type = 'Piston') = (new.fuel_unit = 'GL')) then
    raise exception 'Invalid fuel unit' using errcode = '23514';
  end if;
  new.revision := gen_random_uuid();
  return new;
end;
$$;
create trigger prepare_aircraft before insert or update on public.aircraft
  for each row execute function private.prepare_aircraft();

revoke all on function private.prepare_aircraft(), private.aircraft_account(),
  private.aircraft_access(boolean), public.aircraft_access(boolean) from public, anon, authenticated;
grant execute on function private.aircraft_account(), private.aircraft_access(boolean),
  public.aircraft_access(boolean) to authenticated;
