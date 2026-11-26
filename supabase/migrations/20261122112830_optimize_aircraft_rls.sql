alter policy aircraft_select_own on public.aircraft
using (created_by = ((select auth.jwt()) ->> 'sub'));

alter policy aircraft_insert_own on public.aircraft
with check (created_by = ((select auth.jwt()) ->> 'sub'));
