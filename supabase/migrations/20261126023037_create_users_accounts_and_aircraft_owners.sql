create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  account_name text not null check (btrim(account_name) <> ''),
  company_name text,
  first_name text,
  last_name text,
  is_company boolean not null default false,
  is_person boolean not null default false,
  contact_first_name text,
  contact_last_name text,
  contact_email text,
  phone_country_code text,
  phone_international_number text,
  phone_national_number text,
  address_line_1 text,
  address_line_2 text,
  city text,
  state text,
  postal_code text,
  country text,
  billing_same_as_address boolean not null default false,
  billing_address_line_1 text,
  billing_address_line_2 text,
  billing_city text,
  billing_state text,
  billing_postal_code text,
  billing_country text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.aircraft_owners (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id),
  aircraft_owner_name text not null check (btrim(aircraft_owner_name) <> ''),
  first_name text,
  last_name text,
  is_company boolean not null default false,
  is_person boolean not null default false,
  contact_first_name text,
  contact_last_name text,
  contact_email text,
  phone_country_code text,
  phone_international_number text,
  phone_national_number text,
  address_line_1 text,
  address_line_2 text,
  city text,
  state text,
  postal_code text,
  country text,
  billing_same_as_address boolean not null default false,
  billing_address_line_1 text,
  billing_address_line_2 text,
  billing_city text,
  billing_state text,
  billing_postal_code text,
  billing_country text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (account_id, id)
);

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  user_type text not null,
  account_id uuid references public.accounts (id),
  aircraft_owner_id uuid,
  first_name text,
  last_name text,
  full_name text,
  phone_country_code text,
  phone_international_number text,
  phone_national_number text,
  photo_path text,
  current_logbook_number numeric,
  is_first_login boolean not null default true,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint users_aircraft_owner_in_account_fk
    foreign key (account_id, aircraft_owner_id) references public.aircraft_owners (account_id, id),
  constraint users_type_membership_check check (
    (user_type = 'jetorg' and account_id is null and aircraft_owner_id is null)
    or (user_type = 'account' and account_id is not null and aircraft_owner_id is null)
    or (user_type = 'aircraft_owner' and account_id is not null and aircraft_owner_id is not null)
  )
);

create table public.roles (
  code text primary key,
  display_name text not null unique,
  assign_aircraft boolean not null,
  crew_license boolean not null,
  crew_medical boolean not null,
  crew_passport boolean not null,
  notifications boolean not null,
  training boolean
);

create table public.user_roles (
  user_id uuid not null references public.users (id) on delete cascade,
  role_code text not null references public.roles (code),
  primary key (user_id, role_code)
);

insert into public.roles (
  code, display_name, assign_aircraft, crew_license, crew_medical, crew_passport, notifications, training
) values
  ('superadmin', 'Superadmin', false, false, false, false, true, null),
  ('admin', 'Admin', false, false, false, false, true, null),
  ('pilot', 'Pilot', true, true, true, true, true, true),
  ('flight_attendant', 'Flight Attendant', true, true, false, true, true, true),
  ('technician', 'Technician', false, true, false, false, true, true),
  ('dispatcher', 'Dispatcher', false, true, false, false, true, null),
  ('financial', 'Financial', false, false, false, false, true, null),
  ('director_of_safety', 'Director of Safety', false, true, false, false, true, null),
  ('director_of_operations', 'Director of Operations', false, true, false, false, true, null);

alter table public.aircraft
  add column account_id uuid references public.accounts (id),
  add column aircraft_owner_id uuid,
  add constraint aircraft_owner_in_account_fk
    foreign key (account_id, aircraft_owner_id) references public.aircraft_owners (account_id, id),
  add constraint aircraft_owner_requires_account_check
    check (aircraft_owner_id is null or account_id is not null);

create index accounts_created_by_idx on public.accounts (created_by);
create index aircraft_owners_created_by_idx on public.aircraft_owners (created_by);
create index users_account_aircraft_owner_idx on public.users (account_id, aircraft_owner_id);
create index users_created_by_idx on public.users (created_by);
create index user_roles_role_code_idx on public.user_roles (role_code);
create index aircraft_account_aircraft_owner_idx on public.aircraft (account_id, aircraft_owner_id);

alter table public.accounts enable row level security;
alter table public.aircraft_owners enable row level security;
alter table public.users enable row level security;
alter table public.roles enable row level security;
alter table public.user_roles enable row level security;

revoke all on table public.accounts, public.aircraft_owners, public.users, public.roles, public.user_roles
  from public, anon, authenticated;
grant select, insert, update, delete
  on table public.accounts, public.aircraft_owners, public.users, public.roles, public.user_roles
  to service_role;
grant select on table public.users, public.roles, public.user_roles to authenticated;

create policy users_select_own on public.users
for select to authenticated
using (id = (select auth.uid()));

create policy roles_select_authenticated on public.roles
for select to authenticated
using (true);

create policy user_roles_select_own on public.user_roles
for select to authenticated
using (user_id = (select auth.uid()));

create policy aircraft_insert_without_membership on public.aircraft
as restrictive
for insert to authenticated
with check (account_id is null and aircraft_owner_id is null);
