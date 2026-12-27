-- Reuse names and emails only within the selected aircraft owner's current fleet.
create function private.schedule_passengers(plane_id uuid, term text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor jsonb := private.schedule_actor();
  owner uuid;
begin
  if actor is null then raise insufficient_privilege; end if;
  select aircraft_owner_id into owner from public.aircraft
    where id=plane_id and account_id=(actor->>'account')::uuid
      and (actor->>'type'='account' or aircraft_owner_id=(actor->>'owner')::uuid);
  if not found then raise insufficient_privilege; end if;
  if term is null or length(btrim(term)) not between 3 and 100 then return '[]'; end if;
  return (
    select coalesce(jsonb_agg(person),'[]') from (
      select distinct on (lower(p->>'email')) jsonb_build_object(
        'first',p->>'first','middle',p->>'middle','last',p->>'last','email',p->>'email'
      ) person
      from private.schedule_events e join public.aircraft a on a.id=e.aircraft_id
        and a.aircraft_owner_id=e.owner_id and a.account_id=e.account_id
      cross join lateral jsonb_array_elements(e.details->'legs') l
      cross join lateral jsonb_array_elements(l->'passengers') p
      where e.kind='Flight' and e.account_id=(actor->>'account')::uuid and e.owner_id=owner
        and strpos(lower(concat_ws(' ',p->>'first',nullif(p->>'middle',''),p->>'last',p->>'email')),lower(btrim(term)))>0
      order by lower(p->>'email'),e.updated_at desc limit 12
    ) matches
  );
end;
$$;

create function public.schedule_passengers(plane_id uuid, term text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.schedule_passengers(plane_id,term);
$$;
revoke all on function private.schedule_passengers(uuid,text),public.schedule_passengers(uuid,text)
  from public,anon,authenticated;
grant execute on function private.schedule_passengers(uuid,text),public.schedule_passengers(uuid,text) to authenticated;
