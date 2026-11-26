create table public.aircraft (
  id uuid primary key default gen_random_uuid(),
  created_by text not null default (auth.jwt() ->> 'sub') check (btrim(created_by) <> ''),
  created_at timestamptz not null default now(),

  aircraft_type text not null references public.aircraft_types (aircraft_type),
  registration text not null check (registration <> '' and registration = upper(btrim(registration))),
  serial_number text,
  owner_name text not null check (btrim(owner_name) <> ''),
  home_base_airport_id integer references public.airports (id),
  seats integer not null default 0 check (seats >= 0),
  scheduling_color text not null default '#000000' check (scheduling_color ~ '^#[0-9A-Fa-f]{6}$'),
  status text not null default 'active' check (status in ('active', 'inactive')),

  fuel_unit text not null check (fuel_unit in ('LB', 'KG')),
  fuel_on_board numeric(14, 2) check (fuel_on_board >= 0),
  fuel_unit_price_usd_per_gallon numeric(14, 2) check (fuel_unit_price_usd_per_gallon >= 0),
  fuel_correction_high integer not null default 200 check (fuel_correction_high >= 0),

  maintenance_email text not null check (btrim(maintenance_email) <> ''),
  additional_maintenance_email text,
  maintenance_contract text not null check (btrim(maintenance_contract) <> ''),
  next_maintenance_date date,

  uses_aircraft_logbook boolean not null default true,
  aircraft_logbook_prefix text,
  aircraft_logbook_starting_number integer,
  maintenance_logbook_prefix text,
  maintenance_logbook_starting_number integer,

  time_format text not null default 'HH:MM' check (time_format in ('HH:MM', 'Decimals')),
  airframe_total_seconds bigint not null default 0 check (airframe_total_seconds >= 0),
  airframe_landings integer check (airframe_landings >= 0),
  engine_1_total_seconds bigint not null default 0 check (engine_1_total_seconds >= 0),
  engine_1_cycles integer check (engine_1_cycles >= 0),
  apu_total_seconds bigint not null default 0 check (apu_total_seconds >= 0),
  apu_cycles integer check (apu_cycles >= 0),

  equipment jsonb not null default '{}'::jsonb,

  constraint aircraft_registration_per_user_key unique (created_by, registration),
  constraint aircraft_logbook_settings_check check (
    case when uses_aircraft_logbook then
      nullif(btrim(aircraft_logbook_prefix), '') is not null
      and coalesce(aircraft_logbook_starting_number, 0) >= 1
      and nullif(btrim(maintenance_logbook_prefix), '') is not null
      and coalesce(maintenance_logbook_starting_number, 0) >= 1
    else
      aircraft_logbook_prefix is null
      and aircraft_logbook_starting_number is null
      and maintenance_logbook_prefix is null
      and maintenance_logbook_starting_number is null
    end
  ),
  constraint aircraft_equipment_object_check check (jsonb_typeof(equipment) = 'object'),
  constraint aircraft_equipment_ads_check check (
    not (equipment ? 'ads') or jsonb_typeof(equipment -> 'ads') = 'array'
  ),
  constraint aircraft_equipment_mode_s_check check (
    not coalesce((equipment -> 'ads') ?| array['B1', 'B2', 'U1', 'U2'], false)
    or (
      jsonb_typeof(equipment -> 'mode_s_hex_code') is not distinct from 'string'
      and nullif(btrim(equipment ->> 'mode_s_hex_code'), '') is not null
    )
  )
);

comment on column public.aircraft.airframe_total_seconds is
  'Canonical elapsed time unit for airframe, engine, and APU, independent of the display format.';
comment on column public.aircraft.equipment is
  'Optional equipment configuration. Store selected codes in arrays (emergency_radio, regional_survival, life_jackets, ads, cpdlc, pbcs, rnav, acars, radio). Store enabled dinghies as numbered entries under dinghies, with optional capacity, and keep covered and color with those entries.';

create index aircraft_aircraft_type_idx on public.aircraft (aircraft_type);
create index aircraft_home_base_airport_id_idx on public.aircraft (home_base_airport_id);

alter table public.aircraft enable row level security;
revoke all on table public.aircraft from public, anon, authenticated;
grant select, insert on table public.aircraft to authenticated;

create policy aircraft_select_own on public.aircraft
for select to authenticated
using (created_by = (select auth.jwt() ->> 'sub'));

create policy aircraft_insert_own on public.aircraft
for insert to authenticated
with check (created_by = (select auth.jwt() ->> 'sub'));
