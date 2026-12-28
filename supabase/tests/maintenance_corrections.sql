-- Exercise published and pending corrections through the authenticated API.
begin;
do $$
declare
  tenant uuid:=gen_random_uuid();
  owner uuid:=gen_random_uuid();
  plane uuid:=gen_random_uuid();
  signer uuid:=gen_random_uuid();
  inspector uuid:=gen_random_uuid();
  manager uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  outside uuid:=gen_random_uuid();
  today date:=(now() at time zone 'UTC')::date;
  report uuid;
  watch bigint;
  action bigint;
  revision uuid;
  proposal uuid;
  original jsonb;
  summary jsonb;
  log jsonb;
  stroke jsonb:='[{"x":10,"y":6,"start":true},{"x":25,"y":12},{"x":36,"y":28}]';
  fresh jsonb:='[{"x":1,"y":44,"start":true},{"x":60,"y":50},{"x":70,"y":35}]';
  bad jsonb;
begin
  insert into public.accounts(id,account_name) values(tenant,'Test corrections'),(outside,'Outside');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Test owner');
  insert into auth.users(id,email_confirmed_at) select id,now() from unnest(array[signer,inspector,manager,other]) id;
  insert into public.users(id,user_type,account_id,full_name) values
    (signer,'account',tenant,'Test signer'),(inspector,'account',tenant,'Test inspector'),
    (manager,'account',tenant,'Reviewer'),(other,'account',outside,'Other account');
  insert into public.user_roles(user_id,role_code) values(signer,'superadmin'),(signer,'technician'),
    (inspector,'technician'),(manager,'admin'),(other,'superadmin');
  insert into public.aircraft(id,registration,aircraft_type,aircraft_owner_id,account_id,created_by,
    fuel_unit,fuel_on_board,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,
    maintenance_logbook_starting_number,airframe_total_seconds,airframe_landings,next_maintenance_date)
    values(plane,'QA-CORR','AT45',owner,tenant,manager,'LB',3000,'qa@example.invalid','TEST',true,
      'FLT',43,'MNT',81,362820,72,today+30);
  insert into private.technician_aircraft(user_id,aircraft_id) values(signer,plane),(inspector,plane);
  insert into private.crew_records(member,kind,issued,expires,details)
    select id,'license',today-3,today,jsonb_build_object('number',id::text,'licenseType','A&P','authority','Test')
    from unnest(array[signer,inspector]) id;
  perform set_config('request.jwt.claim.sub',signer::text,true);
  report:=public.report_maintenance(plane,gen_random_uuid(),today,'KMIA','Original discrepancy');
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'watch',signer,'Test signer','technician') returning id into watch;
  original:=jsonb_build_object('signer',signer,'license',signer::text,'signed_at',now(),'points',stroke);
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature)
    values(report,watch,1,'Original watch',signer,'original',original) returning id into revision;
  insert into private.maintenance_attachments(version_id,filename,mime,content)
    values(revision,'proof.pdf','application/pdf',convert_to('%PDF-1.4 test','utf8'));
  set local role anon;
  begin
    perform public.maintenance_corrections(report);
    raise exception 'Anonymous access';
  exception when insufficient_privilege then null; end;
  set local role authenticated;
  summary:=public.maintenance_logbooks(plane)->0;
  log:=public.maintenance_corrections(report);
  if not (summary @> '{"signed":true,"canEdit":false,"status":"Open","mwi":true}')
    or not (log#>'{actions,0}' @> '{"canRequest":true,"detail":"Original watch"}')
    or log::text like '%points%' then raise exception 'Unexpected signed detail %',log; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.request_maintenance_correction(report,revision,watch,'New','Explanation',fresh);
    raise exception 'Manager signed on behalf of technician';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',signer::text,true);
  foreach bad in array array['[]'::jsonb,'[{"x":1,"y":2}]'::jsonb,
    jsonb_set(fresh,'{1,x}','-9'),jsonb_set(fresh,'{0,name}','"Spoof"')] loop
    begin
      perform public.request_maintenance_correction(report,revision,watch,'New','Explanation',bad);
      raise exception 'Malformed stroke';
    exception when invalid_parameter_value then null; end;
  end loop;
  begin
    perform public.request_maintenance_correction(report,revision,watch,'New','Explanation',stroke#-'{0,start}');
    raise exception 'Signature reused';
  exception when sqlstate 'J1202' then null; end;
  begin
    perform public.request_maintenance_correction(report,revision,watch,'New',' ',fresh);
    raise exception 'Blank reason';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.request_maintenance_correction(report,revision,watch,'Original watch','No change',fresh);
    raise exception 'No-op';
  exception when invalid_parameter_value then null; end;
  proposal:=public.request_maintenance_correction(report,revision,watch,'Corrected watch','Explanation',fresh);
  if ((public.maintenance_logbooks(plane)->0)-'correction') is distinct from (summary-'correction')
    then raise exception 'Pending changed published report'; end if;
  begin
    perform public.request_maintenance_correction(report,revision,watch,'Another','Explanation',fresh);
    raise exception 'Duplicate proposal';
  exception when serialization_failure then null; end;
  begin
    perform public.review_maintenance_correction(report,proposal,true,null);
    raise exception 'Self approval by Superadmin';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',other::text,true);
  if public.maintenance_corrections(report) is not null then raise exception 'Cross-account history'; end if;
  begin
    perform public.review_maintenance_correction(report,proposal,true,null);
    raise exception 'Cross-account review';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',inspector::text,true);
  if public.maintenance_corrections(report)#>'{actions,0,history}'<>'[]' then raise exception 'Leaked pending'; end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.review_maintenance_correction(report,proposal,false,' ');
    raise exception 'Rejected without reason';
  exception when invalid_parameter_value then null; end;
  perform public.review_maintenance_correction(report,proposal,false,'Incomplete');
  perform set_config('request.jwt.claim.sub',signer::text,true);
  if public.maintenance_logbooks(plane)->0 is distinct from summary then raise exception 'Rejected version published'; end if;
  proposal:=public.request_maintenance_correction(report,revision,watch,'Corrected watch','Test',jsonb_set(fresh,'{1,x}','52'));
  reset role;
  update private.crew_records set expires=today-1 where member=signer;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.review_maintenance_correction(report,proposal,true,null);
    raise exception 'Expired credential';
  exception when insufficient_privilege then null; end;
  update private.crew_records set expires=today where member=signer;
  delete from private.technician_aircraft where user_id=signer;
  begin
    perform public.review_maintenance_correction(report,proposal,true,null);
    raise exception 'Revoked assignment';
  exception when insufficient_privilege then null; end;
  insert into private.technician_aircraft(user_id,aircraft_id) values(signer,plane);
  set local role authenticated;
  perform public.review_maintenance_correction(report,proposal,true,null);
  begin
    perform public.review_maintenance_correction(report,proposal,false,'Replay');
    raise exception 'Replay accepted';
  exception when serialization_failure then null; end;
  log:=public.maintenance_corrections(report);
  if not (log#>'{actions,0}' @> '{"detail":"Corrected watch","version":2}')
    or jsonb_array_length(log#>'{actions,0,history}')<>2 or not (log#>'{actions,0,history}' @>
      '[{"before":"Original watch","decision":"approved","reviewer":"Reviewer"},{"decision":"rejected","rejection":"Incomplete"}]')
    or log::text like '%points%' then raise exception 'Wrong history %',log; end if;
  reset role;
  if private.maintenance_file_metadata(proposal) is distinct from private.maintenance_file_metadata(revision)
    or (select signature from private.maintenance_versions where id=revision)<>original then raise exception 'Lost evidence'; end if;
  perform set_config('request.jwt.claim.sub',signer::text,true);
  revision:=proposal;
  proposal:=public.request_maintenance_correction(report,revision,watch,'Late','Test',jsonb_set(fresh,'{1,x}','41'));
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'corrective',signer,'Test signer','technician') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,signature,inspector_signature,fields)
    values(report,action,1,'Closed',signer,'original',original,
      original||jsonb_build_object('signer',inspector,'license',inspector::text),'{"inspector_required":true}')
    returning id into revision;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.review_maintenance_correction(report,proposal,true,null);
    raise exception 'Stale approval';
  exception when serialization_failure then null; end;
  perform public.review_maintenance_correction(report,proposal,false,'Superseded');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',signer::text,true);
  proposal:=public.request_maintenance_correction(report,revision,action,'Closure detail','Test',jsonb_set(fresh,'{1,x}','22'));
  perform set_config('request.jwt.claim.sub',manager::text,true);
  begin
    perform public.review_maintenance_correction(report,proposal,true,null);
    raise exception 'Missing second signature';
  exception when check_violation then null; end;
  begin
    perform public.inspect_maintenance_correction(report,proposal,fresh);
    raise exception 'Wrong inspector';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',inspector::text,true);
  if public.maintenance_corrections(report)#>>'{actions,0,history,0,canInspect}' is distinct from 'true'
    then raise exception 'Missing inspection'; end if;
  perform public.inspect_maintenance_correction(report,proposal,jsonb_set(fresh,'{1,x}','23'));
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.review_maintenance_correction(report,proposal,true,null);
  if public.maintenance_corrections(report)#>>'{actions,0,detail}' is distinct from 'Closure detail'
    or not (public.maintenance_logbooks(plane)->0 @> '{"status":"Closed","mwi":false,"folio":"MNT-00081"}')
    then raise exception 'Wrong closure'; end if;
  reset role;
  if not exists(select from public.aircraft where id=plane and maintenance_logbook_starting_number=82
    and aircraft_logbook_starting_number=43 and fuel_on_board=3000 and airframe_landings=72
    and next_maintenance_date=today+30) then raise exception 'Changed aircraft'; end if;

  -- A Pilot's signed deferral remains Closed/DMI with the same supplied deadline and category.
  insert into public.user_roles(user_id,role_code) values(signer,'pilot');
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(signer,'AT45');
  insert into private.pilot_aircraft(user_id,aircraft_id) values(signer,plane);
  insert into private.crew_records(member,kind,issued,details)
    values(signer,'license',today,'{"number":"TEST-ATP","licenseType":"ATP","authority":"Test"}');
  perform set_config('request.jwt.claim.sub',signer::text,true);
  report:=public.report_maintenance(plane,gen_random_uuid(),today,'KMIA','Other discrepancy');
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    values(report,'defer',signer,'Test signer','pilot') returning id into action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,requested_by,decision,
      signature,category,due_date,fields)
    values(report,action,1,'Deferred',signer,'original',original||'{"license":"TEST-ATP","role":"pilot"}',
      'B',today+3,'{"mel":"TEST-MEL"}') returning id into revision;
  delete from private.pilot_type_ratings where user_id=signer;
  begin
    perform public.request_maintenance_correction(report,revision,action,'Deferred detail','Test',jsonb_set(fresh,'{1,x}','31'));
    raise exception 'Technician scope substituted for Pilot';
  exception when insufficient_privilege then null; end;
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(signer,'AT45');
  set local role authenticated;
  proposal:=public.request_maintenance_correction(report,revision,action,'Deferred detail','Test',jsonb_set(fresh,'{1,x}','31'));
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform public.review_maintenance_correction(report,proposal,true,null);
  if not (public.maintenance_logbooks(plane) @> jsonb_build_array(jsonb_build_object(
    'id',report,'status','Closed','dmi',true,'due',today+3))) then raise exception 'DMI changed'; end if;
  reset role;
  if not exists(select from private.maintenance_current where version_id=proposal and category='B'
    and fields='{"mel":"TEST-MEL"}') then raise exception 'Changed deferral details'; end if;
end;
$$;
rollback;
