-- Run against an isolated database with the project migrations installed.
begin;
do $$
declare
  jet uuid := gen_random_uuid();
  tenant uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  neighbor uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  chief uuid := gen_random_uuid();
  pilot uuid := gen_random_uuid();
  reader uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  invited uuid := gen_random_uuid();
  ticket uuid;
  rev uuid;
  details jsonb := jsonb_build_object('first','Jamie','last','Orion','phone','+12025550147',
    'codes',array['admin','financial'],'status','active','type','aircraft_owner','account',tenant,'owner',owner);
begin
  insert into public.accounts(id,account_name) values(tenant,'Test A'),(other,'Test B');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name)
    values(owner,tenant,'Test Owner'),(neighbor,tenant,'Neighbor');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[jet,manager,chief,pilot,reader,outsider]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values
    (jet,'jetorg',null,null),(manager,'account',tenant,null),(chief,'account',tenant,null),
    (pilot,'account',tenant,null),(reader,'aircraft_owner',tenant,neighbor),(outsider,'account',other,null);
  insert into public.user_roles(user_id,role_code) values(jet,'superadmin'),(manager,'admin'),(chief,'superadmin'),
    (pilot,'pilot'),(pilot,'dispatcher'),(pilot,'admin'),(reader,'financial');
  perform set_config('request.jwt.claim.sub',pilot::text,true);
  set local role authenticated;
  begin perform public.user_directory(); raise exception 'Pilot + Dispatcher gained access';
    exception when insufficient_privilege then null; end;
  begin perform public.prepare_directory_invite(chief,'test@example.com',details); raise exception 'Forged actor';
    exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  if jsonb_array_length(public.user_directory()->'rows')<>4 then raise exception 'Account scope'; end if;
  reset role;
  set local role service_role;
  begin perform public.prepare_directory_invite(manager,'qa@example.com',details||'{"codes":["superadmin"]}');
    raise exception 'Admin granted superadmin'; exception when insufficient_privilege then null; end;
  begin perform public.prepare_directory_invite(manager,'qa@example.com',details||jsonb_build_object('account',other));
    raise exception 'Cross-account'; exception when insufficient_privilege then null; end;
  begin perform public.prepare_directory_invite(reader,'qa@example.com',details);
    raise exception 'Reader invited'; exception when insufficient_privilege then null; end;
  begin perform public.prepare_directory_invite(jet,'qa@example.com',details);
    raise exception 'JetOrg invited an owner'; exception when insufficient_privilege then null; end;
  ticket := public.prepare_directory_invite(manager,'qa@example.com',details);
  reset role;
  begin
    insert into auth.users(id,email,raw_user_meta_data) values(invited,'wrong@example.com',jsonb_build_object('jet_invite',ticket));
    raise exception 'Wrong address'; exception when insufficient_privilege then null;
  end;
  insert into auth.users(id,email,invited_at,raw_user_meta_data) values(invited,'qa@example.com',now(),jsonb_build_object('jet_invite',ticket));
  if (select count(*) from public.user_roles where user_id=invited)<>2 then raise exception 'Roles missing'; end if;
  begin perform public.prepare_directory_invite(manager,'QA@example.com',details);
    raise exception 'Duplicate allowed'; exception when unique_violation then null; end;
  if private.directory_actor(invited) is not null then raise exception 'Unconfirmed account accessed directory'; end if;
  update auth.users set email_confirmed_at=now() where id=invited;
  begin perform public.prepare_directory_invite(invited,'wrong-owner@example.com',details||jsonb_build_object('owner',neighbor));
    raise exception 'Wrong owner'; exception when insufficient_privilege then null; end;
  begin perform public.prepare_directory_invite(manager,'wrong-account@example.com',details||jsonb_build_object('owner',gen_random_uuid()));
    raise exception 'Nonexistent owner'; exception when insufficient_privilege then null; end;
  ticket := public.prepare_directory_invite(invited,'same-owner@example.com',details);
  perform public.cancel_directory_invite(ticket);
  perform set_config('request.jwt.claim.sub',manager::text,true);
  select revision into strict rev from public.users where id=chief;
  begin perform public.change_directory_user(chief,rev,details,false);
    raise exception 'Admin edited superadmin'; exception when insufficient_privilege then null; end;
  select revision into strict rev from public.users where id=invited and aircraft_owner_id=owner;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',invited::text,true);
  if jsonb_array_length(public.user_directory()->'rows')<>1 then raise exception 'Owner scope'; end if;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin perform public.change_directory_user(invited,rev,details,false);
    raise exception 'Unauthorized edit'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin perform public.change_directory_user(invited,rev,null,true);
    raise exception 'Admin deleted'; exception when insufficient_privilege then null; end;
  begin perform public.change_directory_user(invited,rev,details||'{"codes":["superadmin"]}',false);
    raise exception 'Admin promoted user'; exception when insufficient_privilege then null; end;
  perform public.change_directory_user(invited,rev,details||'{"last":"Edited","status":"inactive"}',false);
  begin perform public.change_directory_user(invited,rev,details,false);
    raise exception 'Stale edit'; exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',invited::text,true);
  if public.directory_access() is not null then raise exception 'Inactive session'; end if;
  reset role;
  select revision into strict rev from public.users where id=invited and last_name='Edited';
  perform set_config('request.jwt.claim.sub',chief::text,true);
  perform public.change_directory_user(invited,rev,null,true);
  if exists(select from auth.users where id=invited) or exists(select from public.user_roles where user_id=invited)
    then raise exception 'Incomplete deletion'; end if;
  perform set_config('request.jwt.claim.sub',jet::text,true);
  select revision into strict rev from public.users where id=chief;
  begin perform public.change_directory_user(chief,rev,null,true);
    raise exception 'Deleted last superadmin'; exception when sqlstate 'J1801' then null; end;
  begin perform public.change_directory_user(chief,rev,details||'{"codes":["superadmin","pilot"]}',false);
    raise exception 'Locked out last superadmin'; exception when sqlstate 'J1801' then null; end;
end;
$$;
rollback;
