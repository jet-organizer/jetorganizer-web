-- Crew and Documents share one source of truth. The small (150 KiB) files
-- live separately so a list never loads bytes and a save or delete is atomic.
create table private.crew_records (
  id uuid primary key default gen_random_uuid(),
  member uuid not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('license','medical','passport','training')),
  issued date not null check (isfinite(issued)),
  expires date,
  notice date generated always as (expires - 30) stored,
  details jsonb not null,
  revision uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  check ((expires is not null and isfinite(expires) and expires >= issued) or (kind='license' and expires is null)),
  check (jsonb_typeof(details)='object' and octet_length(details::text)<=4096)
);
create index crew_records_member_kind on private.crew_records(member,kind);
create table private.crew_attachments (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references private.crew_records(id) on delete cascade,
  filename text not null check (length(btrim(filename)) between 1 and 240 and filename !~ '[[:cntrl:]/]'),
  mime text not null,
  content bytea not null check (octet_length(content) between 1 and 153600),
  check ((mime='image/jpeg' and substring(content from 1 for 3)=decode('ffd8ff','hex'))
      or (mime='image/png' and substring(content from 1 for 8)=decode('89504e470d0a1a0a','hex'))
      or (mime='application/pdf' and substring(content from 1 for 5)=decode('255044462d','hex')))
);
create index crew_attachments_record on private.crew_attachments(record_id);
alter table private.crew_records enable row level security;
alter table private.crew_attachments enable row level security;
revoke all on private.crew_records, private.crew_attachments from public, anon, authenticated;

-- Derive the union of the target's role capabilities. Never trust the
-- browser to specify the caller, organization or applicable crew sections.
create function private.crew_members(target uuid)
returns table(id uuid, name text, organization text, kinds text[], "canManage" boolean)
language sql stable security definer set search_path = '' as $$
  with viewer as materialized (select private.directory_access() actor)
  select u.id, coalesce(nullif(u.full_name,''),au.email),
    coalesce(o.aircraft_owner_name,a.account_name,'JetOrganizer'), permissions.kinds,
    actor->>'level'='superadmin' or (actor->>'level'='admin' and not permissions.privileged)
  from viewer cross join public.users u
  join auth.users au on au.id=u.id
  left join public.accounts a on a.id=u.account_id
  left join public.aircraft_owners o on o.id=u.aircraft_owner_id
  cross join lateral (
    select array_remove(array[
        case when bool_or(r.crew_license) then 'license' end,
        case when bool_or(r.crew_medical) then 'medical' end,
        case when bool_or(r.crew_passport) then 'passport' end,
        case when bool_or(r.training) then 'training' end
      ],null) kinds, bool_or(r.code='superadmin') privileged
    from public.user_roles ur join public.roles r on r.code=ur.role_code where ur.user_id=u.id
  ) permissions
  where (target is null or u.id=target) and cardinality(permissions.kinds)>0
    and private.in_directory(actor,u.account_id,u.aircraft_owner_id)
  order by 2,1;
$$;

create function private.crew_workspace(target uuid, members_only boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  members jsonb;
  records jsonb;
begin
  if not coalesce(private.directory_access()->>'level' in ('reader','admin','superadmin'),false)
    then raise insufficient_privilege; end if;
  select jsonb_agg(m) into members from private.crew_members(target) m;
  if target is not null and members is null then raise insufficient_privilege; end if;
  if not members_only then
    select jsonb_agg(jsonb_build_object(
      'id',c.id,'member',c.member,'revision',c.revision,'kind',c.kind,'details',c.details,
      'issued',c.issued,'expires',c.expires,'notice',c.notice,
      'files',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'name',f.filename,'size',octet_length(f.content))
        order by f.filename,f.id) from private.crew_attachments f where f.record_id=c.id),'[]'))
      order by c.expires nulls last,c.created_at desc)
    into records from private.crew_records c
    join private.crew_members(target) m on m.id=c.member and c.kind=any(m.kinds);
  end if;
  return jsonb_build_object('members',coalesce(members,'[]'),'records',coalesce(records,'[]'));
end;
$$;

create function private.crew_file(file_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name',f.filename,'mime',f.mime,'data',encode(f.content,'base64'))
  from private.crew_attachments f join private.crew_records c on c.id=f.record_id
  join lateral private.crew_members(c.member) m on c.kind=any(m.kinds)
  where f.id=file_id;
$$;

create function private.write_crew_record(target uuid, record_id uuid, expected_revision uuid,
  payload jsonb, uploads jsonb, removed uuid[], deleting boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  previous private.crew_records;
  saved_id uuid;
  category text := payload->>'kind';
  d jsonb := payload->'details';
  required_keys text[];
  k text;
begin
  perform pg_advisory_xact_lock(18261227);
  if record_id is not null then
    select * into previous from private.crew_records where id=record_id and member=target for update;
    if not found then raise insufficient_privilege; end if;
    category := previous.kind;
  end if;
  if not exists(select from private.crew_members(target) m where m."canManage" and category=any(m.kinds))
    then raise insufficient_privilege; end if;
  if previous.revision is distinct from expected_revision then raise serialization_failure; end if;
  if deleting then
    if record_id is null then raise invalid_parameter_value; end if;
    delete from private.crew_records where id=record_id;
    return record_id;
  end if;
  if category is distinct from payload->>'kind' then raise invalid_parameter_value; end if;
  required_keys := case category
    when 'license' then array['number','licenseType','authority']
    when 'medical' then array['medicalClass','authority']
    when 'passport' then array['number','nationality','birth']
    when 'training' then array['title','company','aircraft','grounding'] end;
  foreach k in array required_keys loop
    if jsonb_typeof(d->k) is distinct from 'string' or length(btrim(d->>k)) not between 1 and 160
      then raise invalid_parameter_value; end if;
  end loop;
  if d-required_keys <> '{}'::jsonb
    or (category='medical' and d->>'medicalClass' not in ('1st','2nd','3rd'))
    or (category='training' and d->>'grounding' not in ('Yes','No'))
    or (category='passport' and ((d->>'birth')::date > (payload->>'issued')::date or not isfinite((d->>'birth')::date)))
    or (category='license' and d->>'licenseType' not in ('Private','ATP','Commercial','CFI','CFII','MEI','TRI','TRE',
      'Radio Telephone Operator','Driver License','Flight Attendant','A&P','Avionics','Check Airman','Dispatcher License'))
    then raise invalid_parameter_value; end if;
  if record_id is null then
    insert into private.crew_records(member,kind,issued,expires,details)
      values(target,category,(payload->>'issued')::date,(payload->>'expires')::date,d) returning id into saved_id;
  else
    update private.crew_records set issued=(payload->>'issued')::date,expires=(payload->>'expires')::date,
      details=d,revision=gen_random_uuid() where id=record_id returning id into saved_id;
    delete from private.crew_attachments f where f.record_id=saved_id and f.id=any(removed);
  end if;
  insert into private.crew_attachments(record_id,filename,mime,content)
    select saved_id,item->>'name',item->>'mime',decode(item->>'data','base64') from jsonb_array_elements(uploads) item;
  return saved_id;
end;
$$;

create function public.crew_workspace(target uuid default null, members_only boolean default false)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.crew_workspace(target,members_only);
$$;
create function public.crew_file(file_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.crew_file(file_id);
$$;
create function public.write_crew_record(target uuid, record_id uuid, expected_revision uuid,
  payload jsonb, uploads jsonb, removed uuid[], deleting boolean)
returns uuid language sql security invoker set search_path = '' as $$
  select private.write_crew_record(target,record_id,expected_revision,payload,uploads,removed,deleting);
$$;
revoke all on function private.crew_members(uuid),private.crew_workspace(uuid,boolean),public.crew_workspace(uuid,boolean),
  private.crew_file(uuid),public.crew_file(uuid),private.write_crew_record(uuid,uuid,uuid,jsonb,jsonb,uuid[],boolean),
  public.write_crew_record(uuid,uuid,uuid,jsonb,jsonb,uuid[],boolean) from public,anon,authenticated;
grant execute on function private.crew_workspace(uuid,boolean),public.crew_workspace(uuid,boolean),
  private.crew_file(uuid),public.crew_file(uuid),private.write_crew_record(uuid,uuid,uuid,jsonb,jsonb,uuid[],boolean),
  public.write_crew_record(uuid,uuid,uuid,jsonb,jsonb,uuid[],boolean) to authenticated;
