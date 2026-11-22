create extension if not exists pg_trgm with schema extensions;

create table public.airports (
  id integer primary key,
  ident text not null,
  iata_code text,
  icao_code text,
  local_code text,
  gps_code text,
  name text not null,
  municipality text,
  iso_region text,
  iso_country text,
  type text not null,
  search_text text generated always as (
    lower(ident || ' ' || coalesce(iata_code, '') || ' ' || coalesce(icao_code, '') || ' ' ||
      coalesce(local_code, '') || ' ' || coalesce(gps_code, '') || ' ' || name || ' ' ||
      coalesce(municipality, ''))
  ) stored
);

create index airports_search_text_trgm_idx
on public.airports using gin (search_text extensions.gin_trgm_ops);

alter table public.airports enable row level security;
revoke all on table public.airports from public, anon, authenticated;
grant select on table public.airports to authenticated;

create policy airports_read_authenticated on public.airports
for select to authenticated
using (true);

create function public.search_airports(search_query text)
returns table (
  id integer,
  ident text,
  iata_code text,
  icao_code text,
  local_code text,
  gps_code text,
  name text,
  municipality text,
  iso_region text,
  iso_country text,
  type text
)
language sql stable security invoker
set search_path = ''
as $$
  with input as (
    select lower(btrim(search_query)) as term
  ), pattern as (
    select term, replace(replace(replace(term, '!', '!!'), '%', '!%'), '_', '!_') as escaped
    from input
  )
  select a.id, a.ident, a.iata_code, a.icao_code, a.local_code, a.gps_code, a.name,
         a.municipality, a.iso_region, a.iso_country, a.type
  from public.airports a
  cross join pattern p
  where char_length(p.term) between 3 and 80
    and a.search_text like ('%' || p.escaped || '%') escape '!'
  order by
    case
      when upper(p.term) in (a.ident, a.iata_code, a.icao_code, a.local_code, a.gps_code) then 0
      when exists (
        select 1 from unnest(array[a.ident, a.iata_code, a.icao_code, a.local_code, a.gps_code]) as code(value)
        where lower(code.value) like (p.escaped || '%') escape '!'
      ) then 1
      else 2
    end,
    (a.iso_country is distinct from 'US'),
    a.name,
    a.id
  limit 15;
$$;

revoke all on function public.search_airports(text) from public, anon, authenticated;
grant execute on function public.search_airports(text) to authenticated;
