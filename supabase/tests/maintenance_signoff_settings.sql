-- JET-12. Test the same RPCs used by Settings, including stale sessions.
begin;
do $$
declare
  tenant uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  owner uuid:=gen_random_uuid();
  chief uuid:=gen_random_uuid();
  manager uuid:=gen_random_uuid();
  tech uuid:=gen_random_uuid();
  jet uuid:=gen_random_uuid();
  proprietor uuid:=gen_random_uuid();
  outsider uuid:=gen_random_uuid();
  actor uuid;
  chosen jsonb:='[{"operation":"watch","type":"Avionics"},{"operation":"corrective","type":"A&P"}]';
  malformed jsonb;
  settings jsonb;
  i integer;
begin
  insert into public.accounts(id,account_name) values(tenant,'Settings QA'),(other,'Unrelated');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Settings owner');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[chief,manager,tech,jet,proprietor,outsider]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id,full_name) values
    (chief,'account',tenant,null,'QA Chief'),(manager,'account',tenant,null,'QA Manager'),
    (tech,'account',tenant,null,'QA Technician'),(jet,'jetorg',null,null,'QA JetOrg'),
    (proprietor,'aircraft_owner',tenant,owner,'QA Owner'),(outsider,'account',other,null,'Other Chief');
  insert into public.user_roles(user_id,role_code) values(chief,'superadmin'),(manager,'admin'),
    (tech,'technician'),(jet,'superadmin'),(proprietor,'superadmin'),(outsider,'superadmin');

  set local role anon;
  begin perform public.maintenance_signoff_settings(); raise exception 'Anonymous read';
    exception when insufficient_privilege then null; end;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  if public.maintenance_signoff_settings() is null or not (public.maintenance_signoff_settings()
    @> '{"editable":true,"revision":0,"policy":[],"history":[]}')
    then raise exception 'Unexpected initial policy'; end if;
  begin perform 1 from private.maintenance_signoff_history; raise exception 'Direct history read';
    exception when insufficient_privilege then null; end;
  begin delete from private.maintenance_signoff_policy; raise exception 'Direct write';
    exception when insufficient_privilege then null; end;
  foreach malformed in array array[null::jsonb,'null','{}','[null]','[{}]',chosen||chosen,
      '[{"type":"ATP","operation":"watch"}]','[{"type":"A&P","operation":"release"}]',
      '[{"type":"A&P","operation":"watch","tenant":"fake"}]'] loop
    begin perform public.save_maintenance_signoff_settings(tenant,0,malformed); raise exception 'Accepted %',malformed;
      exception when invalid_parameter_value then null; end;
  end loop;
  settings:=public.save_maintenance_signoff_settings(tenant,0,chosen);
  if settings->>'revision' is distinct from '1' or not (settings->'policy' @> chosen)
    or settings#>>'{history,0,actor}' is distinct from 'QA Chief' or settings#>'{history,0,previous}'<>'[]'
    then raise exception 'First revision %',settings; end if;
  perform public.save_maintenance_signoff_settings(tenant,1,chosen);
  begin perform public.save_maintenance_signoff_settings(tenant,0,'[]'); raise exception 'Stale edit';
    exception when serialization_failure then null; end;
  foreach actor in array array[manager,tech,proprietor,jet,outsider] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    settings:=public.maintenance_signoff_settings();
    if actor=manager then
      if settings is null or settings->>'editable'<>'false' or not (settings->'policy' @> chosen)
        or settings#>>'{history,0,revision}'<>'1' then raise exception 'Missing read-only policy'; end if;
    elsif actor=outsider then
      if settings->>'account' is distinct from other::text or settings->'history'<>'[]' or settings->'policy'<>'[]'
        then raise exception 'Cross-account data'; end if;
    elsif settings is not null then raise exception 'Unauthorized settings read'; end if;
    begin perform public.save_maintenance_signoff_settings(tenant,1,'[]'); raise exception 'Unauthorized settings change';
      exception when insufficient_privilege then null; end;
  end loop;

  reset role;
  insert into private.maintenance_signoff_policy values(tenant,'watch','Legacy');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',chief::text,true);
  settings:=public.save_maintenance_signoff_settings(tenant,1,'[]');
  if settings->'policy' is distinct from '[{"type":"Legacy","operation":"watch"}]'::jsonb
    or not (settings#>'{history,0,previous}' @> chosen) then raise exception 'Lost external policy'; end if;
  for i in 2..11 loop
    perform public.save_maintenance_signoff_settings(tenant,i,case when i%2=0 then chosen else '[]'::jsonb end);
  end loop;
  if jsonb_array_length(public.maintenance_signoff_settings()->'history')<>10
    or public.maintenance_signoff_settings(3)#>>'{history,1,revision}' is distinct from '1'
    then raise exception 'History pagination'; end if;
  reset role;
  update public.accounts set status='inactive' where id=tenant;
  set local role authenticated;
  if public.maintenance_signoff_settings() is not null then raise exception 'Inactive account'; end if;
  begin perform public.save_maintenance_signoff_settings(tenant,12,chosen); raise exception 'Inactive account edited policy';
    exception when insufficient_privilege then null; end;
end;
$$;
rollback;
