-- Existing rows are activity-only snapshots. Never infer historical aircraft deltas.
alter table private.aircraft_logbooks
  drop constraint aircraft_logbooks_member_fkey,
  drop constraint aircraft_logbooks_account_id_fkey,
  add foreign key (account_id) references public.accounts on delete restrict,
  alter column member drop not null, alter column flown drop not null,
  drop constraint aircraft_logbooks_check,
  add column status text not null default 'Filled' check (status in ('Incomplete','Filled','Amended','Voided')),
  add column number text,
  add column details jsonb not null default '{}',
  add column request jsonb,
  add column fuel_unit text,
  add column version integer not null default 1,
  add constraint closed_activity check (status='Incomplete' or
    (member is not null and flown is not null and greatest(landing_day,landing_night)>0)),
  add unique(aircraft_id,number);

create table private.logbook_history (
  seq bigint generated always as identity primary key,
  logbook uuid not null references private.aircraft_logbooks on delete restrict,
  snapshot jsonb not null
);
create index logbook_timeline on private.logbook_history(logbook,seq desc);
alter table private.logbook_history enable row level security;
revoke all on private.logbook_history from public,anon,authenticated,service_role;

-- Immutable evidence survives profile removal. Only the current effective row feeds currency.
create or replace view private.completed_activity with (security_invoker=true) as
  select id,revision,account_id,member,aircraft_type,flown,source,takeoff_day,takeoff_night,landing_day,landing_night,
    null::text as registration from private.pilot_activity
  union all
  select id,revision,account_id,member,aircraft_type,flown,'logbook',takeoff_day,takeoff_night,landing_day,landing_night,
    registration from private.aircraft_logbooks where status in ('Filled','Amended');

create or replace function private.check_activity_overlap() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_table_name='aircraft_logbooks' then
    if new.status in ('Filled','Amended') and exists(select from private.pilot_activity a where a.member=new.member
      and a.account_id=new.account_id and a.aircraft_type=new.aircraft_type and a.flown=new.flown and a.source='internal')
      then raise exclusion_violation; end if;
  elsif new.source='internal' and exists(select from private.aircraft_logbooks b where b.status in ('Filled','Amended')
    and b.member=new.member and b.account_id=new.account_id and b.aircraft_type=new.aircraft_type and b.flown=new.flown)
    then raise exclusion_violation;
  end if;
  return new;
end;
$$;

drop trigger check_logbook_overlap on private.aircraft_logbooks;
update private.aircraft_logbooks b set fuel_unit=(select a.fuel_unit from public.aircraft a where a.id=b.aircraft_id),
  details=jsonb_build_object('member',member,'flown',flown,
  'takeoff_day',takeoff_day,'takeoff_night',takeoff_night,'landing_day',landing_day,'landing_night',landing_night);
create trigger check_logbook_overlap before insert or update on private.aircraft_logbooks
  for each row execute function private.check_activity_overlap();

create function private.logbook_snapshot(b private.aircraft_logbooks, action text, reason text)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('action',action,'reason',reason,'actor',b.updated_by,
    'name',(select coalesce(nullif(full_name,''),nullif(concat_ws(' ',first_name,last_name),''))
      from public.users where id=b.updated_by),'at',b.updated_at,
    'version',b.version,'status',b.status,'data',b.details,'request',b.request,
    'pilot',(select full_name from public.users where id=b.member and account_id=b.account_id))
$$;
insert into private.logbook_history(logbook,snapshot)
select id,private.logbook_snapshot(b,'import','Existing pilot activity') from private.aircraft_logbooks b;

-- Admin authority follows the directory. A pilot may record only their own assigned flight.
create function private.logbook_rights(actor jsonb, plane uuid, crew uuid[], credited uuid)
returns jsonb language sql stable set search_path='' as $$
  with eligible as (
    select c.id from private.schedule_crew(actor) c where c.id=any(crew) and plane=any(c.aircraft)
      and (private.activity_account(actor,c.id) is not null or c.id=auth.uid())
  ), rights as (
    select actor->>'level' in ('admin','superadmin') as manager,
      exists(select from eligible where id=auth.uid()) as flying,
      credited is null or exists(select from eligible where id=credited) as allowed
  )
  select jsonb_build_object('manage',manager and allowed,'write',allowed and (manager or flying),
    'pilots',array(select id from eligible order by id)) from rights
$$;

-- Invalidate forms opened against a previous plan without changing completed evidence.
create function private.invalidate_logbook_draft() returns trigger language plpgsql set search_path='' as $$
begin
  update private.aircraft_logbooks set revision=gen_random_uuid() where event_id=new.id and status='Incomplete';
  return new;
end;
$$;
revoke all on function private.invalidate_logbook_draft() from public,anon,authenticated,service_role;
create trigger refresh_logbook_draft after update of revision on private.schedule_events
  for each row execute function private.invalidate_logbook_draft();

-- Pending legs use the live plan. A draft follows the plan until submission.
create view private.logbook_entries with (security_invoker=true) as
select p.*, b.id,coalesce(b.revision,p.revision) as token,coalesce(b.status,'Pending') as status,
  b.number,b.details,b.request,b.member,coalesce(b.version,0) as version,b.fuel_unit
from private.planned_logbooks p left join private.aircraft_logbooks b
  on b.event_id=p.event_id and b.route_key=p.route_key
where b.id is null or (b.status='Incomplete' and b.aircraft_id=p.aircraft_id and b.owner_id=p.owner_id)
union all
select b.event_id,b.revision,b.account_id,b.owner_id,b.aircraft_id,b.registration,b.aircraft_type,b.route_key,
  b.origin,b.destination,b.scheduled,b.timing,b.crew,b.id,b.revision,b.status,b.number,b.details,b.request,b.member,b.version,b.fuel_unit
from private.aircraft_logbooks b where b.status<>'Incomplete';
revoke all on private.logbook_entries from public,anon,authenticated,service_role;

create or replace function private.aircraft_logbooks_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  actor jsonb := private.schedule_actor();
begin
  if actor is null then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg((to_jsonb(e)-'{account_id,owner_id,crew,aircraft_id,id,token,member}'::text[])
    || private.logbook_rights(actor,a.id,e.crew,case when e.status<>'Incomplete' then e.member end)
    || jsonb_build_object('revision',e.token,'unit',coalesce(e.fuel_unit,a.fuel_unit),'apu',t.apu<>'N','engines',t.engine_count,
      'history',coalesce((select jsonb_agg(h.snapshot order by h.seq desc)
        from private.logbook_history h where h.logbook=e.id),'[]'::jsonb))
    order by e.scheduled desc,e.event_id,e.route_key),'[]'::jsonb)
  from private.logbook_entries e join public.aircraft_types t on t.aircraft_type=e.aircraft_type
  left join public.aircraft a on a.id=e.aircraft_id and a.account_id=e.account_id and a.aircraft_owner_id=e.owner_id
  where e.account_id=(actor->>'account')::uuid and (actor->>'type'='account' or e.owner_id=(actor->>'owner')::uuid)
    and (actor->>'level'<>'denied' or exists(select from private.schedule_crew(actor) c
      where c.id=auth.uid() and a.id=any(c.aircraft))));

end;
$$;

-- The four UTC readings start on flown. A clock rollback crosses midnight once.
create function private.logbook_values(data jsonb, draft boolean, has_apu boolean)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  k text;
  d jsonb := jsonb_strip_nulls(data);
  stamps integer[] := '{}';
  minute integer;
  n int;
begin
  if jsonb_typeof(d) is distinct from 'object' or length(d::text)>5000 or
    d - '{member,flown,takeoff_day,takeoff_night,landing_day,landing_night,out,off,on,in,distance,apu_minutes,apu_cycles,fuel_off,fuel_on,uplift,remark}'::text[] <> '{}'
    then raise check_violation; end if;
  if d ? 'member' then d:=jsonb_set(d,'{member}',to_jsonb((d->>'member')::uuid)); end if;
  if d ? 'remark' and (jsonb_typeof(d->'remark')<>'string' or length(d->>'remark')>1000) then raise check_violation; end if;
  if d ? 'flown' and (d->>'flown' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or not isfinite((d->>'flown')::date))
    then raise check_violation; end if;
  foreach k in array array['takeoff_day','takeoff_night','landing_day','landing_night','apu_minutes','apu_cycles','distance','fuel_off','fuel_on','uplift'] loop
    if d ? k and (jsonb_typeof(d->k)<>'number' or d->>k !~ '^[0-9]{1,9}([.][0-9]{1,2})?$'
      or (k not in ('fuel_off','fuel_on','uplift','distance') and d->>k !~ '^[0-9]+$')) then raise check_violation; end if;
  end loop;
  if not has_apu and d ?| array['apu_minutes','apu_cycles'] then raise check_violation; end if;
  foreach k in array array['out','off','on','in'] loop
    if d ? k then
      if d->>k !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise check_violation; end if;
      minute := extract(epoch from (d->>k)::time)::integer/60;
      n := cardinality(stamps);
      if minute<stamps[n] then minute:=minute+1440; end if;
      stamps:=array_append(stamps,minute);
    end if;
  end loop;
  if draft then return d; end if;
  if not (d ?& array['member','flown','takeoff_day','takeoff_night','landing_day','landing_night'])
    or (d->>'landing_day')::int+(d->>'landing_night')::int<1
    or cardinality(stamps) not in (0,4)
    or (d ?| array['fuel_off','fuel_on','uplift'] and
      (not (d ?& array['fuel_off','fuel_on']) or (d->>'fuel_off')::numeric < (d->>'fuel_on')::numeric))
    then raise check_violation; end if;
  if cardinality(stamps)=4 then
    if stamps[3]<=stamps[2] or stamps[4]<stamps[3] or stamps[4]-stamps[1]>=1440 then raise check_violation; end if;
    d:=d||jsonb_build_object('flight_minutes',stamps[3]-stamps[2],'block_minutes',stamps[4]-stamps[1]);
  end if;
  return d;
end;
$$;

-- Add only the signed difference, retaining all later postings and manual adjustments.
create function private.logbook_effect(d jsonb)
returns table(seconds bigint, landings int, cycles int, apu_seconds bigint, apu_cycles int, fuel numeric)
language sql immutable set search_path='' as $$
  select coalesce((d->>'flight_minutes')::bigint,0)*60,
    coalesce((d->>'landing_day')::int,0)+coalesce((d->>'landing_night')::int,0),
    case when d is null then 0 else 1 end,
    coalesce((d->>'apu_minutes')::bigint,0)*60,coalesce((d->>'apu_cycles')::int,0),
    coalesce((d->>'uplift')::numeric,0)+coalesce((d->>'fuel_on')::numeric-(d->>'fuel_off')::numeric,0)
$$;

create function private.post_logbook(plane uuid, engines int, prior jsonb, revised jsonb, issue_number boolean)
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
    fuel_on_board=case when delta.fuel=0 then fuel_on_board else coalesce(fuel_on_board,0)+delta.fuel end,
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
    d:=private.logbook_values(payload-'reason',operation='draft',spec.apu<>'N');
    if operation='request' and (d=e.details or (e.number is null and
      d ?| array['apu_minutes','apu_cycles','out','off','on','in','fuel_off','fuel_on','uplift']))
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
      details,updated_by,number,status,version,fuel_unit)
    values(trip,route,e.account_id,e.owner_id,e.aircraft_id,e.registration,e.aircraft_type,e.origin,e.destination,
      e.scheduled,e.timing,e.crew,selected,(d->>'flown')::date,coalesce((d->>'takeoff_day')::int,0),
      coalesce((d->>'takeoff_night')::int,0),coalesce((d->>'landing_day')::int,0),coalesce((d->>'landing_night')::int,0),
      d,auth.uid(),case when closing then plane.aircraft_logbook_prefix||'-'||
        lpad(plane.aircraft_logbook_starting_number::text,greatest(5,length(plane.aircraft_logbook_starting_number::text)),'0') end,
      case when closing then 'Filled' else 'Incomplete' end,closing::int,plane.fuel_unit)
    on conflict(event_id,route_key) do update set scheduled=e.scheduled,timing=e.timing,crew=e.crew,
      member=excluded.member,flown=excluded.flown,takeoff_day=excluded.takeoff_day,takeoff_night=excluded.takeoff_night,
      landing_day=excluded.landing_day,landing_night=excluded.landing_night,details=d,updated_by=auth.uid(),updated_at=now(),
      revision=gen_random_uuid(),number=excluded.number,status=excluded.status,version=excluded.version
      where existing.status='Incomplete' and existing.revision=expected_revision
    returning * into b;
    if not found then raise serialization_failure; end if;
  else
    if operation in ('approve','void') and e.number is not null then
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
      details=d,member=selected,flown=(d->>'flown')::date,takeoff_day=(d->>'takeoff_day')::int,
      takeoff_night=(d->>'takeoff_night')::int,landing_day=(d->>'landing_day')::int,landing_night=(d->>'landing_night')::int,
      updated_by=auth.uid(),updated_at=now(),revision=gen_random_uuid()
      where id=e.id and revision=expected_revision returning * into b;
    if not found then raise serialization_failure; end if;
  end if;
  insert into private.logbook_history(logbook,snapshot) values(b.id,private.logbook_snapshot(b,operation,reason));
end;
$$;

revoke all on function private.logbook_snapshot(private.aircraft_logbooks,text,text),
  private.logbook_rights(jsonb,uuid,uuid[],uuid),private.logbook_values(jsonb,boolean,boolean),
  private.logbook_effect(jsonb),private.post_logbook(uuid,int,jsonb,jsonb,boolean)
  from public,anon,authenticated,service_role;
drop function private.logbook_pilots(jsonb);
