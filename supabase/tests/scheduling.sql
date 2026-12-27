-- Isolated fixtures. The transaction also rolls back on success.
begin;
do $$
declare
  tenant uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  foreign_owner uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  dispatcher uuid := gen_random_uuid();
  combined uuid := gen_random_uuid();
  owner_pilot uuid := gen_random_uuid();
  inactive_pilot uuid := gen_random_uuid();
  proprietor uuid := gen_random_uuid();
  jet uuid := gen_random_uuid();
  actor uuid;
  second_owner uuid := gen_random_uuid();
  plane uuid;
  second_plane uuid;
  event uuid;
  maintenance uuid;
  maintenance_rev uuid;
  itinerary jsonb;
  saved jsonb;
  rev uuid;
  flight jsonb := '{"kind":"Flight","details":{"trip":"Round trip","crew":[],"legs":[
    {"from":{"id":3622},"to":{"id":3685},"date":"2026-12-28","time":"15:30","reference":"Departure","passengers":[],"requirements":[]},
    {"from":{"id":3685},"to":{"id":3622},"date":"2026-12-30","time":"15:30","reference":"Departure","passengers":[],"requirements":[]}]}}';
  work jsonb := '{"kind":"Maintenance","details":{"start":"2026-12-28","title":"JET10 QA","mro":"","detail":"","days":"2","before":"0","after":"1","files":[]}}';
begin
  insert into public.accounts(id,account_name) values (tenant,'JET10 A'),(other,'JET10 B');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name)
    values (owner,tenant,'Test Owner'),(foreign_owner,other,'Outside');
  insert into auth.users(id,email_confirmed_at)
    select id,now() from unnest(array[member,outsider,dispatcher,combined,proprietor,jet,owner_pilot,inactive_pilot]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id) values
    (member,'account',tenant,null),(outsider,'account',other,null),(dispatcher,'account',tenant,null),
    (combined,'account',tenant,null),(proprietor,'aircraft_owner',tenant,owner),(jet,'jetorg',null,null),
    (owner_pilot,'aircraft_owner',tenant,owner),(inactive_pilot,'aircraft_owner',tenant,owner);
  update public.users set status='inactive' where id=inactive_pilot;
  insert into public.user_roles(user_id,role_code) values (dispatcher,'dispatcher'),(dispatcher,'admin'),
    (combined,'pilot'),(combined,'dispatcher'),(jet,'superadmin'),(member,'financial'),
    (outsider,'pilot'),(owner_pilot,'pilot'),(inactive_pilot,'pilot');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(second_owner,tenant,'Other owner');
  insert into public.aircraft(aircraft_type,registration,aircraft_owner_id,account_id,created_by,fuel_unit,
    maintenance_email,maintenance_contract,uses_aircraft_logbook,scheduling_color)
    values ('A320','TEST-JO-1122',owner,tenant,member,'LB','qa@example.com','QA',false,'#123456'),
      ('A320','SECOND',second_owner,tenant,member,'LB','qa@example.com','QA',false,'#ABCDEF');
  select id into plane from public.aircraft where account_id=tenant and aircraft_owner_id=owner;
  select id into second_plane from public.aircraft where account_id=tenant and aircraft_owner_id=second_owner;
  insert into private.pilot_aircraft(user_id,aircraft_id) values (owner_pilot,plane),(inactive_pilot,plane);
  insert into private.pilot_type_ratings(user_id,aircraft_type) values (owner_pilot,'A320'),(inactive_pilot,'A320');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',member::text,true);
  if jsonb_array_length(public.scheduling_access(true)->'planes')<>2 then raise exception 'Account fleet'; end if;
  -- A pilot in the account roster may still be ineligible for the selected aircraft.
  saved := public.scheduling_access(true)->'crew';
  if jsonb_array_length(saved) is distinct from 2
    or not saved @> jsonb_build_array(jsonb_build_object('id',owner_pilot),jsonb_build_object('id',combined))
    then raise exception 'Unexpected account pilot roster'; end if;
  foreach actor in array array[owner_pilot,inactive_pilot,outsider,member] loop
    begin
      perform public.change_schedule(second_plane,null,null,
        jsonb_set(flight,'{details,crew}',jsonb_build_array(actor)),false);
      raise exception 'Ineligible crew assigned to another owner aircraft: %',actor;
    exception when insufficient_privilege then null; end;
  end loop;
  perform public.change_schedule(second_plane,null,null,flight,false);
  perform set_config('request.jwt.claim.sub',proprietor::text,true);
  if jsonb_array_length(public.scheduling_access(true)->'planes')<>1
    or public.scheduling_access(true)#>>'{planes,0,color}' is distinct from '#123456'
    or public.read_schedule('2026-12-01')<>'[]'::jsonb then raise exception 'Owner scope'; end if;
  saved := public.scheduling_access(true)->'crew';
  if jsonb_array_length(saved) is distinct from 1 or saved#>>'{0,id}' is distinct from owner_pilot::text
    then raise exception 'Unexpected owner pilot roster'; end if;
  begin
    perform public.change_schedule(plane,null,null,
      jsonb_set(flight,'{details,crew}',jsonb_build_array(inactive_pilot)),false);
    raise exception 'Inactive pilot assigned within the same owner';
  exception when insufficient_privilege then null; end;
  flight := jsonb_set(flight,'{details,crew}',jsonb_build_array(owner_pilot));
  begin
    perform public.change_schedule(second_plane,null,null,flight,false);
    raise exception 'Other owner allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.change_schedule(plane,null,null,work,false);
    raise exception 'Owner maintenance allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.change_schedule(plane,null,null,jsonb_set(flight,'{details,legs,0,time}','"15:37"'),false);
    raise exception 'Invalid time saved';
  exception when check_violation then null; end;
  flight := jsonb_set(flight,'{details,legs,0,passengers}',
    '[{"email":"test@example.com","first":"Test","middle":"","last":"Passenger","phone":"","birth":"","documents":[]}]');
  flight := jsonb_set(flight,'{details,legs,0,requirements}',
    '[{"type":"Hotel","description":"Test reservation","vendor":""}]');
  event := public.change_schedule(plane,null,null,flight,false);
  if public.read_schedule(null,event)#>>'{0,details,crew,0}' is distinct from owner_pilot::text
    then raise exception 'Active owner pilot assignment missing'; end if;
  if public.schedule_passengers(plane,'test passenger')#>>'{0,email}' is distinct from 'test@example.com'
    or public.schedule_passengers(plane,'test@')->0 ? 'documents'
    or public.schedule_passengers(plane,'te')<>'[]'::jsonb then raise exception 'Passenger lookup'; end if;
  begin
    perform public.schedule_passengers(second_plane,'test');
    raise exception 'Cross-owner passenger lookup';
  exception when insufficient_privilege then null; end;
  if public.read_schedule('2026-12-29')#>>'{0,legs,0,from}' is distinct from 'JFK'
    or public.read_schedule('2026-12-29')#>>'{0,details}' is not null
    or public.read_schedule('2027-01-01') <> '[]'::jsonb then raise exception 'Date range'; end if;
  rev := (public.read_schedule(null,event)#>>'{0,revision}')::uuid;
  perform public.change_schedule(plane,event,rev,jsonb_set(flight,'{details,legs,0,time}','"15:45"'),false);
  if public.read_schedule(null,event)#>>'{0,details,legs,0,time}' is distinct from '15:45' then raise exception 'Flight update'; end if;
  begin
    perform public.change_schedule(plane,event,rev,null,false);
    raise exception 'Stale deletion';
  exception when no_data_found then null; end;
  rev := (public.read_schedule(null,event)#>>'{0,revision}')::uuid;
  foreach actor in array array[jet,dispatcher,outsider] loop
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if actor<>outsider and public.scheduling_access(true) is not null then raise exception 'Access leak'; end if;
    begin
      if public.read_schedule(null,event)<>'[]'::jsonb then raise exception 'Details leaked'; end if;
    exception when insufficient_privilege then null; end;
    begin
      perform public.change_schedule(plane,event,rev,null,false);
      raise exception 'Unauthorized deletion';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',combined::text,true);
  if public.schedule_passengers(second_plane,'test')<>'[]'::jsonb then raise exception 'Passenger scope'; end if;
  if jsonb_array_length(public.read_schedule('2026-12-01'))<>2 then raise exception 'Combined roles'; end if;
  begin
    perform public.change_schedule(plane,null,null,work,false);
    raise exception 'Missing overlap warning';
  exception when exclusion_violation then null; end;
  begin
    perform public.change_schedule(plane,null,null,jsonb_set(work,'{details,files}',
      '[{"name":"invalid.pdf","data":"data:application/pdf;base64,SGVsbG8="}]'),true);
    raise exception 'Bad file accepted';
  exception when check_violation then null; end;
  work := jsonb_set(work,'{details,files}','[{"name":"test.pdf","data":"data:application/pdf;base64,JVBERi0="}]');
  maintenance := public.change_schedule(plane,null,null,work,true);
  perform public.change_schedule(plane,maintenance,(public.read_schedule(null,maintenance)#>>'{0,revision}')::uuid,
    jsonb_set(work,'{details,title}','"Revised"'),true);
  if public.read_schedule(null,maintenance)#>>'{0,title}' is distinct from 'Revised'
    or public.read_schedule(null,maintenance)#>>'{0,end}' is distinct from '2026-12-30' then raise exception 'Maintenance edit'; end if;
  maintenance_rev := (public.read_schedule(null,maintenance)#>>'{0,revision}')::uuid;
  perform set_config('request.jwt.claim.sub',proprietor::text,true);
  saved := public.read_schedule(null,maintenance)->0;
  if saved->>'title' is distinct from 'Revised' or saved->'details' is distinct from 'null'::jsonb
    then raise exception 'Owner must see only the maintenance summary'; end if;
  begin
    perform public.change_schedule(plane,maintenance,maintenance_rev,work,true);
    raise exception 'Owner edited account maintenance';
  exception when no_data_found or insufficient_privilege then null; end;
  begin
    perform public.change_schedule(plane,maintenance,maintenance_rev,null,false);
    raise exception 'Owner deleted account maintenance';
  exception when no_data_found or insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',combined::text,true);
  perform public.change_schedule(plane,maintenance,maintenance_rev,null,false);
  reset role;
  insert into public.user_roles(user_id,role_code) values(proprietor,'pilot');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',proprietor::text,true);
  perform public.change_schedule(plane,event,rev,null,false);
  if public.read_schedule('2026-12-01')<>'[]'::jsonb then raise exception 'Deletion failed'; end if;

  -- Reproduce the three-leg owner trip with a document on the middle leg only.
  itinerary := '{"kind":"Flight","details":{"trip":"Multi-leg","crew":[],"legs":[
    {"from":{"id":3622},"to":{"id":3685},"date":"2026-12-28","time":"12:00","reference":"Departure","passengers":[],"requirements":[]},
    {"from":{"id":3685},"to":{"id":3422},"date":"2026-12-29","time":"12:00","reference":"Departure","passengers":[
      {"email":"qa@example.com","first":"Test","middle":"","last":"JET10","phone":"","birth":"","documents":[
        {"type":"Passport","number":"TEST-27D","issued":"","expires":"","nationality":"","files":[{"name":"test.pdf","data":"data:application/pdf;base64,JVBERi0="}]}]}],"requirements":[]},
    {"from":{"id":3422},"to":{"id":3622},"date":"2026-12-31","time":"12:00","reference":"Departure","passengers":[],"requirements":[]}]}}';
  begin
    perform public.change_schedule(plane,null,null,itinerary #- '{details,legs,1,time}',false);
    raise exception 'Missing time saved';
  exception when check_violation then null; end;
  begin
    perform public.change_schedule(plane,null,null,jsonb_set(itinerary,'{details,crew}',jsonb_build_array(combined)),false);
    raise exception 'Owner assigned an account-only pilot';
  exception when insufficient_privilege then null; end;
  itinerary := jsonb_set(itinerary,'{details,crew}',jsonb_build_array(combined));
  perform set_config('request.jwt.claim.sub',combined::text,true);
  begin
    perform public.change_schedule(plane,null,null,itinerary,false);
    raise exception 'Unassigned account pilot accepted';
  exception when insufficient_privilege then null; end;
  reset role;
  insert into private.pilot_aircraft(user_id,aircraft_id) values(combined,plane),(combined,second_plane);
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(combined,'AT45');
  set local role authenticated;
  begin
    perform public.change_schedule(plane,null,null,itinerary,false);
    raise exception 'Aircraft assignment bypassed type rating';
  exception when insufficient_privilege then null; end;
  reset role;
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(combined,'A320');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',proprietor::text,true);
  select c into strict saved from jsonb_array_elements(public.scheduling_access(true)->'crew') c
    where c->>'id'=combined::text;
  if saved->'aircraft' is distinct from jsonb_build_array(plane) then raise exception 'Other owner aircraft leaked'; end if;
  event := public.change_schedule(plane,null,null,itinerary,false);
  -- Revoking the assignment must not rewrite this trip or authorize a new one.
  reset role;
  delete from private.pilot_type_ratings where user_id=combined and aircraft_type='A320';
  delete from private.pilot_aircraft where user_id=combined and aircraft_id=plane;
  set local role authenticated;
  begin
    perform public.change_schedule(plane,null,null,itinerary,false);
    raise exception 'Revoked pilot assigned to a new flight';
  exception when insufficient_privilege then null; end;
  saved := public.read_schedule('2026-12-30')->0;
  if saved#>>'{legs,1,to}' is distinct from 'BOS' or saved->'details' is distinct from 'null'::jsonb
    then raise exception 'Incorrect multi-leg summary'; end if;
  saved := public.read_schedule(null,event)->0;
  perform public.change_schedule(plane,event,(saved->>'revision')::uuid,
    jsonb_set(itinerary,'{details,legs,1,time}','"12:15"'),false);
  saved := public.read_schedule(null,event)->0;
  if saved#>'{details,crew}' is distinct from itinerary#>'{details,crew}'
    or saved#>'{details,legs,1,passengers}' is distinct from itinerary#>'{details,legs,1,passengers}'
    or saved#>'{details,legs,0,passengers}' is distinct from '[]'::jsonb
    or saved#>'{details,legs,2,passengers}' is distinct from '[]'::jsonb
    or saved#>>'{legs,1,time}' is distinct from '12:15'
    or public.schedule_passengers(plane,'qa@')->0 ? 'documents'
    then raise exception 'Multi-leg edit changed crew, time or document scope'; end if;
  perform public.change_schedule(plane,event,(saved->>'revision')::uuid,null,false);
  if public.read_schedule('2026-12-01')<>'[]'::jsonb or public.schedule_passengers(plane,'qa@')<>'[]'::jsonb
    then raise exception 'Multi-leg deletion left schedule or passenger data'; end if;
  reset role;
  foreach actor in array array[member,proprietor] loop
    delete from public.user_roles where user_id=actor;
    perform set_config('request.jwt.claim.sub',actor::text,true);
    if public.scheduling_access() is null then raise exception 'Base visibility'; end if;
    insert into public.user_roles(user_id,role_code) values(actor,'dispatcher');
    if public.scheduling_access() is not null then raise exception 'Dispatcher visibility'; end if;
    insert into public.user_roles(user_id,role_code) values(actor,'pilot');
    if public.scheduling_access() is null then raise exception 'Combined visibility'; end if;
    delete from public.user_roles where user_id=actor and role_code='dispatcher';
    if public.scheduling_access() is null then raise exception 'Pilot visibility'; end if;
  end loop;
  reset role;
end;
$$;
rollback;
