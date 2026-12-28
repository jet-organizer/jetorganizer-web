-- Synthetic profiles exist only in the socket-only local cluster.
do $$
declare
  tenant uuid := gen_random_uuid();
  owner uuid := gen_random_uuid();
  plane uuid := gen_random_uuid();
  admin uuid := '00000000-0000-4000-8000-000000000001';
  pilot uuid := '00000000-0000-4000-8000-000000000002';
  owner_admin uuid := '00000000-0000-4000-8000-000000000003';
  jetorg uuid := '00000000-0000-4000-8000-000000000004';
  second uuid := gen_random_uuid();
  today date := (now() at time zone 'UTC')::date;
  trip jsonb;
begin
  insert into public.accounts(id,account_name) values(tenant,'Jet Labs');
  insert into public.aircraft_owners(id,account_id,aircraft_owner_name) values(owner,tenant,'Miami Aviation');
  insert into auth.users(id,email,email_confirmed_at)
    select id,id::text||'@example.invalid',now() from unnest(array[admin,pilot,owner_admin,jetorg,second]) id;
  insert into public.users(id,user_type,account_id,aircraft_owner_id,full_name) values
    (admin,'account',tenant,null,'Test Administrator'),(pilot,'account',tenant,null,'Alex Morgan'),
    (second,'aircraft_owner',tenant,owner,'Sam Rivera'),(owner_admin,'aircraft_owner',tenant,owner,'Test Owner'),
    (jetorg,'jetorg',null,null,'Test Superadmin');
  insert into public.user_roles(user_id,role_code) values
    (admin,'superadmin'),(pilot,'pilot'),(second,'pilot'),(owner_admin,'superadmin'),(jetorg,'superadmin');
  insert into public.account_settings(account_id,logbook_logo_source,dispatch_service,aircraft_management_company,
    charter,invoices,passengers_logbook,separate_day_night,landing_window_days,total_landings,sic_landing_currency,can_act_as_pilot_flying)
    values(tenant,'account','nothing',true,false,false,false,false,90,3,true,false);
  insert into public.aircraft(id,aircraft_type,registration,aircraft_owner_id,account_id,created_by,
    fuel_unit,fuel_on_board,maintenance_email,maintenance_contract,uses_aircraft_logbook,
    aircraft_logbook_prefix,aircraft_logbook_starting_number,maintenance_logbook_prefix,maintenance_logbook_starting_number,
    airframe_total_seconds,airframe_landings,engine_1_total_seconds,engine_1_cycles,engine_2_total_seconds,engine_2_cycles,
    apu_total_seconds,apu_cycles,home_base_airport_id,scheduling_color,seats)
  values(plane,'AT45','TEST-LB-01',owner,tenant,admin,'LB',3000,'service@example.invalid','Local',true,
    'FLT',41,'MNT',81,360900,70,324600,61,289200,52,109500,40,3685,'#3368BA',20);
  insert into private.pilot_type_ratings(user_id,aircraft_type) values(pilot,'AT45'),(second,'AT45');
  insert into private.pilot_aircraft(user_id,aircraft_id) values(pilot,plane),(second,plane);
  perform set_config('request.headers',jsonb_build_object('x-local-actor',admin)::text,true);
  trip:=jsonb_build_object('kind','Flight','details',jsonb_build_object('trip','Multi-leg',
    'crew',array[pilot,second],'pic',pilot,'sic',second,'legs',jsonb_build_array(
      jsonb_build_object('from',jsonb_build_object('id',3685),'to',jsonb_build_object('id',3531),
        'date',today,'time','12:00','reference','Departure','passengers','[]'::jsonb,'requirements','[]'::jsonb),
      jsonb_build_object('from',jsonb_build_object('id',3531),'to',jsonb_build_object('id',20757),
        'date',today,'time','15:00','reference','Departure','passengers','[]'::jsonb,'requirements','[]'::jsonb))));
  perform public.change_schedule(plane,null,null,trip,false);
end;
$$;
