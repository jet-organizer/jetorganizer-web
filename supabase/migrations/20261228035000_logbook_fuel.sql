-- Keep the starting balance even if a correction later removes the fuel readings.
alter table private.aircraft_logbooks add column fuel_opening numeric;
-- For previously posted entries this is an accounting baseline, not a measured quantity.
update private.aircraft_logbooks
  set fuel_opening=(details->>'fuel_off')::numeric-coalesce((details->>'uplift')::numeric,0)
  where version>0 and details ? 'fuel_off';

create table private.logbook_receipts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null,
  route_key text not null,
  filename text not null check (length(btrim(filename)) between 1 and 240),
  mime text not null,
  content bytea not null check (octet_length(content) between 1 and 153600),
  check ((mime='image/jpeg' and substr(content,1,3)=decode('ffd8ff','hex'))
      or (mime='image/png' and substr(content,1,8)=decode('89504e470d0a1a0a','hex'))
      or (mime='application/pdf' and substr(content,1,5)=decode('255044462d','hex'))),
  foreign key(event_id,route_key) references private.aircraft_logbooks(event_id,route_key)
    deferrable initially deferred
);
create index logbook_receipts_leg on private.logbook_receipts(event_id,route_key);
alter table private.logbook_receipts enable row level security;
revoke all on private.logbook_receipts from public,anon,authenticated,service_role;

-- The list and private downloads use exactly the same scope, including pilot assignments.
create function private.visible_logbooks(actor jsonb) returns setof private.logbook_entries
language sql stable set search_path='' as $$
  select e.* from private.logbook_entries e
  where e.account_id=(actor->>'account')::uuid and (actor->>'type'='account' or e.owner_id=(actor->>'owner')::uuid)
    and (actor->>'level'<>'denied' or exists(select from private.schedule_crew(actor) c
      join public.aircraft a on a.id=any(c.aircraft) and a.account_id=e.account_id and a.aircraft_owner_id=e.owner_id
      where c.id=auth.uid() and a.id=e.aircraft_id))
$$;

create function private.logbook_receipt(file_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('name',r.filename,'mime',r.mime,'data',encode(r.content,'base64'))
  from private.logbook_receipts r where r.id=file_id and exists (
    select from private.visible_logbooks(private.schedule_actor()) e
    where e.event_id=r.event_id and e.route_key=r.route_key and e.id is not null)
$$;
create function public.logbook_receipt(file_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.logbook_receipt(file_id)
$$;
revoke all on function public.logbook_receipt(uuid),private.logbook_receipt(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.logbook_receipt(uuid),private.logbook_receipt(uuid) to authenticated;

-- Removed and rejected receipts remain available in the immutable audit snapshots.
create function private.save_logbook_receipts(e private.logbook_entries, retained jsonb, uploads jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  item jsonb;
  metadata jsonb;
  result jsonb := '[]';
  total integer := 0;
begin
  if jsonb_typeof(retained)<>'array' or jsonb_typeof(uploads)<>'array' then raise check_violation; end if;
  for item in select value from jsonb_array_elements(retained) loop
    select value into metadata from jsonb_array_elements(e.details->'receipts')
      where value->>'id'=item->>'id';
    if not found or result @> jsonb_build_array(metadata) then raise check_violation; end if;
    result:=result||metadata;
  end loop;
  for item in select value from jsonb_array_elements(uploads) loop
    if not (item ?& array['name','mime','data']) or length(item->>'data')>204800 then raise check_violation; end if;
    insert into private.logbook_receipts(event_id,route_key,filename,mime,content)
      values(e.event_id,e.route_key,item->>'name',item->>'mime',decode(item->>'data','base64'))
      returning jsonb_build_object('id',id,'name',filename,'size',octet_length(content),'source','fuel') into metadata;
    total:=total+(metadata->>'size')::int;
    if total>921600 then raise check_violation; end if;
    result:=result||metadata;
  end loop;
  return case when result='[]' then '{}'::jsonb else jsonb_build_object('receipts',result) end;
end;
$$;

create function private.convert_logbook_uplift(amount numeric, source text, target text)
returns numeric language plpgsql immutable strict set search_path='' as $$
declare
  liters numeric;
begin
  if target not in ('LB','KG','GL') or source not in (target,'GL','IMP GL','LTS') then raise check_violation; end if;
  if source=target then return amount; end if;
  liters:=amount * case source when 'IMP GL' then 4.54609 when 'GL' then 3.785411784 else 1 end;
  return round(liters * case target when 'LB' then 6.7 when 'KG' then 6.7*0.45359237 else 1 end / 3.785411784,2);
end;
$$;

create function private.logbook_fuel_values(raw jsonb, e private.logbook_entries, plane public.aircraft,
  opening numeric, draft boolean, has_apu boolean) returns jsonb language plpgsql set search_path='' as $$
declare
  d jsonb := jsonb_strip_nulls(raw);
  k text;
  amount numeric;
  source text := coalesce(d->>'uplift_unit',plane.fuel_unit);
  added numeric;
  correction numeric;
  cause text := d->>'fuel_cause';
  extra jsonb := '{}';
begin
  -- Only raw inputs are authoritative. The old native-unit payload remains readable.
  if d ? 'uplift' and not d ? 'uplift_amount' then
    if d ? 'uplift_unit' then raise check_violation; end if;
    d:=d||jsonb_build_object('uplift_amount',d->'uplift');
  end if;
  foreach k in array array['uplift_amount','engine_run'] loop
    if d ? k and (jsonb_typeof(d->k)<>'number' or d->>k !~ '^[0-9]{1,9}([.][0-9]{1,2})?$')
      then raise check_violation; end if;
  end loop;
  amount:=(d->>'uplift_amount')::numeric;
  if amount is not null then
    added:=private.convert_logbook_uplift(amount,source,plane.fuel_unit);
    extra:=jsonb_build_object('uplift_amount',amount,'uplift_unit',source);
    d:=d||jsonb_build_object('uplift',added);
  elsif d ? 'uplift_unit' then raise check_violation;
  end if;
  if d ? 'uplift_date' then
    if not coalesce(amount>0,false) or d->>'uplift_date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or not isfinite((d->>'uplift_date')::date) then raise check_violation; end if;
    extra:=extra||jsonb_build_object('uplift_date',d->>'uplift_date');
  elsif not draft and amount>0 then
    -- Do not invent dates for unmodified uplifts recorded before this migration.
    if e.version=0 or e.details ? 'uplift_date' or source<>plane.fuel_unit
      or added is distinct from (e.details->>'uplift')::numeric then raise check_violation; end if;
    extra:='{}';
  end if;
  d:=private.logbook_values(d-'{uplift_amount,uplift_unit,uplift_date,fuel_before,fuel_used,fuel_correction,fuel_cause,engine_run,receipts,uploads}'::text[],draft,has_apu);
  if d ?| array['fuel_off','fuel_on','uplift'] then
    if e.fuel_unit is not null and e.fuel_unit<>plane.fuel_unit then raise serialization_failure; end if;
    if raw ? 'fuel_before' and (raw->>'fuel_before')::numeric is distinct from opening then raise serialization_failure; end if;
    correction:=opening+coalesce(added,0)-(d->>'fuel_off')::numeric;
    extra:=extra||jsonb_strip_nulls(jsonb_build_object('fuel_before',opening,'fuel_correction',correction,
      'fuel_used',(d->>'fuel_off')::numeric-(d->>'fuel_on')::numeric));
  end if;
  if correction>plane.fuel_correction_high then
    if cause is null and not draft then raise check_violation; end if;
    if cause not in ('Long APU Usage','Long Taxi','Maintenance Engine Run','Unknown') then raise check_violation; end if;
    extra:=extra||jsonb_strip_nulls(jsonb_build_object('fuel_cause',cause,'engine_run',raw->'engine_run'));
  elsif cause is not null then raise check_violation;
  end if;
  if raw ? 'engine_run' and cause is distinct from 'Maintenance Engine Run' then raise check_violation; end if;
  return d||extra||private.save_logbook_receipts(e,raw->'receipts',raw->'uploads');
end;
$$;
revoke all on function private.visible_logbooks(jsonb),
  private.save_logbook_receipts(private.logbook_entries,jsonb,jsonb),
  private.convert_logbook_uplift(numeric,text,text),
  private.logbook_fuel_values(jsonb,private.logbook_entries,public.aircraft,numeric,boolean,boolean)
  from public,anon,authenticated,service_role;

create or replace function private.aircraft_logbooks_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  actor jsonb := private.schedule_actor();
begin
  if actor is null then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg((to_jsonb(e)-'{account_id,owner_id,crew,aircraft_id,id,token,member}'::text[])
    || private.logbook_rights(actor,a.id,e.crew,case when e.status<>'Incomplete' then e.member end)
    || jsonb_build_object('revision',e.token,'unit',coalesce(e.fuel_unit,a.fuel_unit),'apu',t.apu<>'N','engines',t.engine_count,
      'fuel_balance',coalesce(b.fuel_opening,a.fuel_on_board,0),'fuel_limit',coalesce(a.fuel_correction_high,0),
      'history',coalesce((select jsonb_agg(h.snapshot order by h.seq desc)
        from private.logbook_history h where h.logbook=e.id),'[]'::jsonb))
    order by e.scheduled desc,e.event_id,e.route_key),'[]'::jsonb)
  from private.visible_logbooks(actor) e left join private.aircraft_logbooks b on b.id=e.id
  join public.aircraft_types t on t.aircraft_type=e.aircraft_type
  left join public.aircraft a on a.id=e.aircraft_id and a.account_id=e.account_id and a.aircraft_owner_id=e.owner_id
  );
end;
$$;

-- Deduct the signed correction once. Previously posted rows keep their original effect.
create or replace function private.logbook_effect(d jsonb)
returns table(seconds bigint, landings int, cycles int, apu_seconds bigint, apu_cycles int, fuel numeric)
language sql immutable set search_path='' as $$
  select coalesce((d->>'flight_minutes')::bigint,0)*60,
    coalesce((d->>'landing_day')::int,0)+coalesce((d->>'landing_night')::int,0),
    case when d is null then 0 else 1 end,
    coalesce((d->>'apu_minutes')::bigint,0)*60,coalesce((d->>'apu_cycles')::int,0),
    coalesce((d->>'uplift')::numeric,0)+coalesce((d->>'fuel_on')::numeric-(d->>'fuel_off')::numeric,0)
      -coalesce((d->>'fuel_correction')::numeric,0)
$$;

create or replace function private.post_logbook(plane uuid, engines int, prior jsonb, revised jsonb, issue_number boolean)
returns void language plpgsql set search_path='' as $$
declare
  delta record;
begin
  select n.seconds-p.seconds as secs,n.landings-p.landings as landings,n.cycles-p.cycles as cycles,
    n.apu_seconds-p.apu_seconds as apu,n.apu_cycles-p.apu_cycles as apu_cycles,n.fuel-p.fuel as fuel
    into delta from private.logbook_effect(prior) p cross join private.logbook_effect(revised) n;
  update public.aircraft set
    airframe_total_seconds=airframe_total_seconds+delta.secs,
    airframe_landings=coalesce(airframe_landings,0)+delta.landings,
    engine_1_total_seconds=engine_1_total_seconds+case when engines>0 then delta.secs else 0 end,
    engine_1_cycles=case when engines>0 then coalesce(engine_1_cycles,0)+delta.cycles else engine_1_cycles end,
    engine_2_total_seconds=case when engines>=2 then coalesce(engine_2_total_seconds,0)+delta.secs else engine_2_total_seconds end,
    engine_2_cycles=case when engines>=2 then coalesce(engine_2_cycles,0)+delta.cycles else engine_2_cycles end,
    engine_3_total_seconds=case when engines>=3 then coalesce(engine_3_total_seconds,0)+delta.secs else engine_3_total_seconds end,
    engine_3_cycles=case when engines>=3 then coalesce(engine_3_cycles,0)+delta.cycles else engine_3_cycles end,
    apu_total_seconds=apu_total_seconds+delta.apu,
    apu_cycles=case when delta.apu_cycles=0 then apu_cycles else coalesce(apu_cycles,0)+delta.apu_cycles end,
    fuel_on_board=case when issue_number and revised ? 'fuel_on' then (revised->>'fuel_on')::numeric
      when delta.fuel=0 then fuel_on_board else coalesce(fuel_on_board,0)+delta.fuel end,
    aircraft_logbook_starting_number=aircraft_logbook_starting_number+issue_number::int
    where id=plane;
end;
$$;

create or replace function private.change_aircraft_logbook(trip uuid,route text,expected_revision uuid,operation text,payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor jsonb;
  e private.logbook_entries;
  plane public.aircraft;
  spec public.aircraft_types;
  rights jsonb;
  b private.aircraft_logbooks;
  d jsonb;
  reason text := btrim(payload->>'reason');
  proposed jsonb;
  opening numeric;
  selected uuid;
  closing boolean := operation='close';
begin
  if operation is null or operation not in ('draft','close','request','approve','reject','void') then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(18261227);
  actor:=private.schedule_actor();
  if actor is null or auth.uid() is null then raise insufficient_privilege; end if;
  if operation in ('draft','close') then
    perform from private.schedule_events s where s.id=trip and s.account_id=(actor->>'account')::uuid for update;
  end if;
  select * into e from private.logbook_entries l where l.event_id=trip and l.route_key=route
    and l.account_id=(actor->>'account')::uuid and (actor->>'type'='account' or l.owner_id=(actor->>'owner')::uuid)
    and l.token=expected_revision;
  if not found then raise serialization_failure; end if;
  select * into plane from public.aircraft a where a.id=e.aircraft_id and a.account_id=e.account_id
    and a.aircraft_owner_id=e.owner_id for update;
  if not found then raise insufficient_privilege; end if;
  select * into spec from public.aircraft_types where aircraft_type=e.aircraft_type;
  rights:=private.logbook_rights(actor,e.aircraft_id,e.crew,case when e.status<>'Incomplete' then e.member end);
  if not coalesce((rights->>'write')::boolean,false)
    or (operation in ('approve','reject','void') and not coalesce((rights->>'manage')::boolean,false))
    then raise insufficient_privilege; end if;
  if (operation in ('draft','close') and e.status not in ('Pending','Incomplete'))
    or (operation in ('request','approve','reject','void') and e.status not in ('Filled','Amended'))
    or ((operation in ('approve','reject')) <> (e.request is not null))
    then raise serialization_failure; end if;
  if operation in ('request','reject','void') and (coalesce(reason,'') !~ '[^[:space:]]' or length(reason)>1000
    or jsonb_typeof(payload->'reason')<>'string') then raise check_violation; end if;
  if operation='approve' then
    reason:=e.request->>'reason';
    d:=e.request->'data';
  elsif operation in ('close','draft','request') then
    select fuel_opening into opening from private.aircraft_logbooks where id=e.id;
    opening:=coalesce(opening,plane.fuel_on_board,0);
    d:=private.logbook_fuel_values(payload-'reason',e,plane,opening,operation='draft',spec.apu<>'N');
    if operation='request' and (
      d-'{fuel_before,fuel_correction,fuel_used}'::text[]=e.details-'{fuel_before,fuel_correction,fuel_used}'::text[]
      or (e.number is null and
      d ?| array['apu_minutes','apu_cycles','out','off','on','in','fuel_off','fuel_on','uplift','receipts']))
      then raise check_violation; end if;
  else
    d:=e.details;
  end if;
  selected:=(d->>'member')::uuid;
  if operation in ('draft','close','request','approve') then
    if selected is not null and not (rights->'pilots' ? selected::text) then raise insufficient_privilege; end if;
    if operation<>'draft' and (selected is null or (d->>'flown')::date>(now() at time zone 'UTC')::date)
      then raise check_violation; end if;
  end if;

  if operation in ('draft','close') then
    if closing then
      perform private.post_logbook(plane.id,spec.engine_count,null,d,true);
    end if;
    insert into private.aircraft_logbooks as existing(event_id,route_key,account_id,owner_id,aircraft_id,registration,
      aircraft_type,origin,destination,scheduled,timing,crew,member,flown,takeoff_day,takeoff_night,landing_day,landing_night,
      details,updated_by,number,status,version,fuel_unit,fuel_opening)
    values(trip,route,e.account_id,e.owner_id,e.aircraft_id,e.registration,e.aircraft_type,e.origin,e.destination,
      e.scheduled,e.timing,e.crew,selected,(d->>'flown')::date,coalesce((d->>'takeoff_day')::int,0),
      coalesce((d->>'takeoff_night')::int,0),coalesce((d->>'landing_day')::int,0),coalesce((d->>'landing_night')::int,0),
      d,auth.uid(),case when closing then plane.aircraft_logbook_prefix||'-'||
        lpad(plane.aircraft_logbook_starting_number::text,greatest(5,length(plane.aircraft_logbook_starting_number::text)),'0') end,
      case when closing then 'Filled' else 'Incomplete' end,closing::int,plane.fuel_unit,case when closing then opening end)
    on conflict(event_id,route_key) do update set scheduled=e.scheduled,timing=e.timing,crew=e.crew,
      member=excluded.member,flown=excluded.flown,takeoff_day=excluded.takeoff_day,takeoff_night=excluded.takeoff_night,
      landing_day=excluded.landing_day,landing_night=excluded.landing_night,details=d,updated_by=auth.uid(),updated_at=now(),
      revision=gen_random_uuid(),number=excluded.number,status=excluded.status,version=excluded.version,
      fuel_opening=excluded.fuel_opening
      where existing.status='Incomplete' and existing.revision=expected_revision
    returning * into b;
    if not found then raise serialization_failure; end if;
  else
    if operation in ('approve','void') and e.number is not null then
      if plane.fuel_unit<>e.fuel_unit and (e.details ? 'fuel_on' or d ? 'fuel_on') then raise serialization_failure; end if;
      perform private.post_logbook(plane.id,spec.engine_count,e.details,case when operation='approve' then d end,false);
    end if;
    if operation='request' then
      proposed:=jsonb_build_object('actor',auth.uid(),'reason',reason,'data',d);
      d:=e.details;
      selected:=e.member;
    end if;
    update private.aircraft_logbooks set
      status=case operation when 'approve' then 'Amended' when 'void' then 'Voided' else e.status end,
      version=e.version+(operation in ('approve','void'))::int,
      request=proposed,
      fuel_opening=case when operation='approve' then coalesce(fuel_opening,(d->>'fuel_before')::numeric) else fuel_opening end,
      details=d,member=selected,flown=(d->>'flown')::date,takeoff_day=(d->>'takeoff_day')::int,
      takeoff_night=(d->>'takeoff_night')::int,landing_day=(d->>'landing_day')::int,landing_night=(d->>'landing_night')::int,
      updated_by=auth.uid(),updated_at=now(),revision=gen_random_uuid()
      where id=e.id and revision=expected_revision returning * into b;
    if not found then raise serialization_failure; end if;
  end if;
  insert into private.logbook_history(logbook,snapshot) values(b.id,private.logbook_snapshot(b,operation,reason));
end;
$$;
