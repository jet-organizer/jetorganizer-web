-- JET-12. Bubble development, Add new entry, December 28, 2026.
-- Codes are display values. Both 72 variants have the same section menu in Bubble.
-- Preserve duplicate codes and labels using stable keys within each chapter.
create table private.ata_chapters (
  id text primary key,
  code text not null check (code ~ '^[0-9]{2,3}$'),
  description text not null
);
create table private.ata_sections (
  chapter_id text not null references private.ata_chapters,
  id text not null,
  code text not null check (code ~ '^[0-9]{2,3}$'),
  description text not null,
  primary key (chapter_id,id)
);
alter table private.ata_chapters enable row level security;
alter table private.ata_sections enable row level security;
revoke all on private.ata_chapters, private.ata_sections from public,anon,authenticated,service_role;

insert into private.ata_chapters(id,code,description) values
  ('00', '00', 'Introduction / Aircraft General'),
  ('01', '01', 'Operations Information'),
  ('05', '05', 'Periodic Inspections'),
  ('06', '06', 'Dimensions and Areas'),
  ('07', '07', 'Lifting & Shoring'),
  ('08', '08', 'Leveling & Weighing'),
  ('09', '09', 'Towing & Taxiing'),
  ('10', '10', 'Parking, Mooring, Storage & Return To Service'),
  ('11', '11', 'Placards & Markings'),
  ('12', '12', 'Servicing Routine Maintenance'),
  ('13', '13', 'Unassigned'),
  ('18', '18', 'Vibration & Noise Analysis (Helicopter Only)'),
  ('19', '19', 'Unassigned'),
  ('20', '20', 'Standard Practices-Airframe'),
  ('21', '21', 'Air Conditioning'),
  ('22', '22', 'Auto Flight'),
  ('23', '23', 'Communications'),
  ('24', '24', 'Electrical Power'),
  ('25', '25', 'Equipment / Furnishings'),
  ('26', '26', 'Fire Protection'),
  ('27', '27', 'Flight Controls'),
  ('28', '28', 'Fuel'),
  ('29', '29', 'Hydraulic Power'),
  ('30', '30', 'Ice & Rain Protection'),
  ('31', '31', 'Indicating / Recording Systems'),
  ('32', '32', 'Landing Gear'),
  ('33', '33', 'Lights'),
  ('34', '34', 'Navigation'),
  ('35', '35', 'Oxygen'),
  ('36', '36', 'Pneumatic'),
  ('37', '37', 'Vacuum'),
  ('38', '38', 'Water/Waste'),
  ('39', '39', 'Electrical Electronic Panels & Multipurpose Compts -UNASSIGNED 2006'),
  ('41', '41', 'Water Ballast'),
  ('42', '42', 'Integrated Modular Avionics'),
  ('44', '44', 'Cabin Systems'),
  ('45', '45', 'Central Maintenance System (CMS)'),
  ('46', '46', 'Information Systems'),
  ('47', '47', 'Inert Gas System'),
  ('49', '49', 'Airborne Auxiliary Power'),
  ('50', '50', 'Cargo and Accessory Compartments'),
  ('51', '51', 'Standard Practices & Structures General'),
  ('52', '52', 'Doors'),
  ('53', '53', 'Fuselage'),
  ('54', '54', 'Nacelles / Pylons'),
  ('55', '55', 'Stabilizers'),
  ('56', '56', 'Windows'),
  ('57', '57', 'Wings'),
  ('60', '60', 'Standard Practices-Propeller / Rotor'),
  ('61', '61', 'Propellers / Propulsion'),
  ('62', '62', 'Rotors'),
  ('63', '63', 'Rotor Drive(s)'),
  ('64', '64', 'Tail Rotor'),
  ('65', '65', 'Tail Rotor Drive'),
  ('66', '66', 'Folding Blades & Tail Pylon'),
  ('67', '67', 'Rotors Flight Control'),
  ('70', '70', 'Standard Practices Engine'),
  ('71', '71', 'Power Plant General'),
  ('72-R', '72', '(R)Engine - Reciprocating'),
  ('72-T', '72', 'Engine Turbine/Turboprop, Ducted Fan/Unducted Fan'),
  ('73', '73', 'Engine Fuel & Control'),
  ('74', '74', 'Ignition'),
  ('75', '75', 'Air'),
  ('76', '76', 'Engine Controls'),
  ('77', '77', 'Engine Indicating'),
  ('78', '78', 'Exhaust'),
  ('79', '79', 'Oil'),
  ('80', '80', 'Starting'),
  ('81', '81', 'Turbines'),
  ('82', '82', 'Water Injection'),
  ('83', '83', 'Accessory Gear Boxes'),
  ('84', '84', 'Propulsion Augmentation'),
  ('91', '91', 'Charts'),
  ('97', '97', 'Wiring Reporting'),
  ('100', '100', 'Manufacturers Technical Data'),
  ('101', '101', 'Specification For Ground Equipment Technical Data'),
  ('102', '102', 'Computer Software Manual'),
  ('103', '103', 'Standarts For Jet Fuel Quality Control At Airports'),
  ('104', '104', 'Guidelines For Aircraft Maintenance Training'),
  ('105', '105', 'Guidelines For Training And Qualifying Personnel In Non Destructive Testing Methods'),
  ('106', '106', 'Sources And Approved Parts Qualification Guidelines'),
  ('115', '115', 'Flight Simulator Systems'),
  ('116', '116', 'Flight Simulator Cuing Systems'),
  ('117', '117', 'Wiring Maintenance Practices/Guidelines'),
  ('300', '300', 'Packaging of Airline Supplies');

insert into private.ata_sections(chapter_id,id,code,description) values
  ('00', '00', '00', 'General'),
  ('01', '00', '00', 'Reserved for Airline Use'),
  ('05', '00', '00', 'General'),
  ('05', '10', '10', 'Time Limits'),
  ('05', '20', '20', 'Scheduled Maintenance Checks'),
  ('05', '30', '30', '[As Required]'),
  ('05', '40', '40', '[As Required]'),
  ('05', '50', '50', 'Unscheduled Maintenance Checks'),
  ('06', '00', '00', 'Those charts, diagrams, and text which show the area, dimensions, stations, access doors / zoning and physical locations, of the major structural members of the aircraft. Includes an explanation of the system of zoning and measurement used.'),
  ('07', '00', '00', 'General'),
  ('07', '10', '10', 'Jacking'),
  ('07', '20', '20', 'Shoring'),
  ('08', '00', '00', 'General'),
  ('08', '10', '10', 'Weighing & Balancing'),
  ('08', '20', '20', 'Leveling'),
  ('09', '00', '00', 'General'),
  ('09', '10', '10', 'Towing'),
  ('09', '20', '20', 'Taxiing'),
  ('10', '00', '00', 'General'),
  ('10', '10', '10', 'Parking / Storage'),
  ('10', '20', '20', 'Mooring'),
  ('10', '30', '30', 'Return To Service'),
  ('11', '00', '00', 'General'),
  ('11', '10', '10', 'Exterior Colour Schemes & Markings'),
  ('11', '20', '20', 'Exterior Placards & Markings'),
  ('11', '30', '30', 'Interior Placards'),
  ('12', '00', '00', 'General'),
  ('12', '10', '10', 'Replenishing'),
  ('12', '20', '20', 'Scheduled Servicing'),
  ('12', '30', '30', 'Unscheduled Servicing'),
  ('13', '00', '00', 'Empty'),
  ('18', '00', '00', 'General'),
  ('18', '10', '10', 'Vibration Analysis'),
  ('18', '20', '20', 'Noise Analysis'),
  ('19', '00', '00', 'Empty'),
  ('20', '00', '00', 'General'),
  ('21', '00', '00', 'General'),
  ('21', '10', '10', 'Compression'),
  ('21', '20', '20', 'Distribution'),
  ('21', '30', '30', 'Pressurization Control'),
  ('21', '40', '40', 'Heating'),
  ('21', '50', '50', 'Cooling'),
  ('21', '60-1', '60', 'Temperature Control'),
  ('21', '60-2', '60', 'Moisture / Air Contaminant Control'),
  ('22', '00', '00', 'General'),
  ('22', '10', '10', 'Autopilot'),
  ('22', '20', '20', 'Speed-Attitude Correction'),
  ('22', '30', '30', 'Auto Throttle'),
  ('22', '40', '40', 'System Monitor'),
  ('22', '50', '50', 'Aerodynamic Load Alleviating'),
  ('23', '00', '00', 'General'),
  ('23', '10', '10', 'Speech Communications'),
  ('23', '15', '15', 'SATCOM'),
  ('23', '20', '20', 'Data Transmission & Automatic Calling'),
  ('23', '30', '30', 'Passenger Address, Entertainment, & Comfort'),
  ('23', '40', '40', 'Interphone'),
  ('23', '50', '50', 'Audio Integrating'),
  ('23', '60', '60', 'Static Discharging'),
  ('23', '70-1', '70', 'Audio & Video Monitoring'),
  ('23', '70-2', '70', 'Integrated Automatic Tuning'),
  ('24', '00', '00', 'General'),
  ('24', '10', '10', 'Generator Drive'),
  ('24', '20', '20', 'AC Generation'),
  ('24', '30', '30', 'DC Generation'),
  ('24', '40', '40', 'External Power'),
  ('24', '50', '50', 'AC Electrical Load Distribution'),
  ('24', '60', '60', 'DC Electrical Load Distribution'),
  ('24', '70', '70', 'Primary & Secondary Power'),
  ('25', '00', '00', 'General'),
  ('25', '10', '10', 'Flight Compartment'),
  ('25', '20', '20', 'Passenger Compartment'),
  ('25', '30', '30', 'Buffet / Galley'),
  ('25', '40', '40', 'Lavatories'),
  ('25', '50', '50', 'Cargo Compartments'),
  ('25', '60', '60', 'Emergency'),
  ('25', '70', '70', 'Accessory Compartments'),
  ('25', '80', '80', 'Insulation'),
  ('26', '00', '00', 'General'),
  ('26', '10', '10', 'Detection'),
  ('26', '20', '20', 'Extinguishing'),
  ('26', '30', '30', 'Explosion Suppression'),
  ('27', '00', '00', 'General'),
  ('27', '10', '10', 'Aileron & Tab'),
  ('27', '20', '20', 'Rudder & Tab'),
  ('27', '30', '30', 'Elevator & Tab'),
  ('27', '40', '40', 'Horizontal Stabilizer / Stabilator'),
  ('27', '50', '50', 'Flaps'),
  ('27', '60', '60', 'Spoiler, Drag Devices & Variable Aerodynamic Fairings'),
  ('27', '70', '70', 'Gust Lock & Damper'),
  ('27', '80', '80', 'Lift Augmenting'),
  ('28', '00', '00', 'General'),
  ('28', '10', '10', 'Storage'),
  ('28', '20', '20', 'Distribution-Drain Valves'),
  ('28', '30', '30', 'Dump'),
  ('28', '40', '40', 'Indicating'),
  ('29', '00', '00', 'General'),
  ('29', '10', '10', 'Main'),
  ('29', '20', '20', 'Auxiliary'),
  ('29', '30', '30', 'Indicating'),
  ('30', '00', '00', 'General'),
  ('30', '10', '10', 'Airfoil'),
  ('30', '20', '20', 'Air Intakes'),
  ('30', '30', '30', 'Pitot & Static'),
  ('30', '40', '40', 'Windows, Windshields, & Doors'),
  ('30', '50', '50', 'Antennas & Radomes'),
  ('30', '60', '60', 'Propellers / Rotors'),
  ('30', '70', '70', 'Water Lines'),
  ('30', '80', '80', 'Detection'),
  ('31', '00', '00', 'General'),
  ('31', '10', '10', 'Instrument & Control Panels'),
  ('31', '20', '20', 'Independent Instruments'),
  ('31', '30', '30', 'Recorders'),
  ('31', '40', '40', 'Central Computers'),
  ('31', '50', '50', 'Central Warning Systems'),
  ('31', '60', '60', 'Central Display Systems'),
  ('31', '70', '70', 'Automatic Data Reporting Systems'),
  ('32', '00', '00', 'General'),
  ('32', '10', '10', 'Main Gear & Doors'),
  ('32', '20', '20', 'Nose Gear / Tail Gear & Doors'),
  ('32', '30', '30', 'Extension & Retraction'),
  ('32', '40', '40', 'Wheels & Brakes'),
  ('32', '50', '50', 'Steering'),
  ('32', '60', '60', 'Position & Warning, and Ground Safety Switch'),
  ('32', '70', '70', 'Supplementary Gear - Skis, Floats'),
  ('33', '00', '00', 'General'),
  ('33', '20', '20', 'Passenger Compartment'),
  ('33', '30', '30', 'Cargo & Service Compartments'),
  ('33', '40', '40', 'Exterior Lighting'),
  ('33', '50', '50', 'Emergency Lighting'),
  ('33', '90', '90', 'Flight Compartment & Annunciator Pane'),
  ('33', '101', '101', 'Flight Compartment & Annunciator Pane'),
  ('34', '00', '00', 'General'),
  ('34', '10', '10', 'Flight Environment Data'),
  ('34', '20', '20', 'Attitude & Direction'),
  ('34', '30', '30', 'Landing & Taxiing Aids'),
  ('34', '40', '40', 'Independent Position Determining'),
  ('34', '50', '50', 'Dependent Position Determining'),
  ('34', '60', '60', 'Flight Management Computing'),
  ('35', '00', '00', 'General'),
  ('35', '10', '10', 'Crew'),
  ('35', '20', '20', 'Passenger'),
  ('35', '30', '30', 'Portable'),
  ('36', '00', '00', 'General'),
  ('36', '10', '10', 'Distribution'),
  ('36', '20', '20', 'Indicating'),
  ('37', '00', '00', 'General'),
  ('37', '10', '10', 'Distribution'),
  ('37', '20', '20', 'Indicating'),
  ('38', '00', '00', 'General'),
  ('38', '10', '10', 'Potable'),
  ('38', '20', '20', 'Wash'),
  ('38', '30', '30', 'Waste Disposal'),
  ('38', '40', '40', 'Air Supply'),
  ('39', '00', '00', 'General'),
  ('39', '10', '10', 'Instrument & Control Panels'),
  ('39', '20', '20', 'Electrical & Electronic Equipment Racks'),
  ('39', '30', '30', 'Electrical & Electronic Junction Boxes'),
  ('39', '40', '40', 'Multipurpose Electronic Components'),
  ('39', '50', '50', 'Integrated Circuits'),
  ('39', '60', '60', 'Printed Circuit Card Assemblies'),
  ('41', '00', '00', 'General'),
  ('41', '10', '10', 'Storage'),
  ('41', '20', '20', 'Dump'),
  ('41', '30', '30', 'Indication'),
  ('42', '00', '00', 'General'),
  ('42', '20', '20', 'Core System'),
  ('42', '30', '30', 'Network Components'),
  ('44', '00', '00', 'General'),
  ('44', '10', '10', 'Cabin Core System'),
  ('44', '20', '20', 'Inflight Entertainment System'),
  ('44', '30', '30', 'External Communication System'),
  ('44', '40', '40', 'Cabin Mass Memory System'),
  ('44', '50', '50', 'Cabin Monitoring System'),
  ('44', '60', '60', 'Miscellaneous Cabin System'),
  ('45', '00', '00', 'General'),
  ('45', '05', '05', 'CMS / Aircraft General'),
  ('45', '20', '20', 'CMS / Airframe Systems'),
  ('45', '45', '45', 'Central Maintenance System'),
  ('45', '46', '46', 'CMS / Airframe Systems'),
  ('45', '50', '50', 'CMS / Structures'),
  ('45', '60', '60', 'CMS / Propellers'),
  ('45', '70', '70', 'CMS / Power Plant'),
  ('46', '00', '00', 'General'),
  ('46', '10', '10', 'Airplane General Information Systems'),
  ('46', '20', '20', 'Flight Deck Information Systems'),
  ('46', '30', '30', 'Maintenance Information Systems'),
  ('46', '40', '40', 'Passenger Cabin Information Systems'),
  ('46', '50', '50', 'Miscellaneous Information Systems'),
  ('47', '00', '00', 'General'),
  ('47', '10', '10', 'Generation/Storage'),
  ('47', '20', '20', 'Distribution'),
  ('47', '30', '30', 'Control'),
  ('47', '40', '40', 'Indicating'),
  ('49', '00', '00', 'General'),
  ('49', '10', '10', 'Power Plant'),
  ('49', '20', '20', 'Engine'),
  ('49', '30', '30', 'Engine Fuel & Control'),
  ('49', '40', '40', 'Ignition / Starting'),
  ('49', '50', '50', 'Air'),
  ('49', '60', '60', 'Engine Controls'),
  ('49', '70', '70', 'Indicating'),
  ('49', '80-1', '80', 'Exhaust'),
  ('49', '80-2', '80', 'Oil'),
  ('50', '00', '00', 'General'),
  ('50', '10', '10', 'Cargo Compartments'),
  ('50', '20', '20', 'Cargo Loading Systems'),
  ('50', '30', '30', 'Cargo Related Systems'),
  ('50', '40', '40', 'Unassigned'),
  ('50', '50', '50', 'Accessory Compartments'),
  ('50', '60', '60', 'Insulation'),
  ('51', '00', '00', 'General'),
  ('51', '10', '10', 'Investigation, Cleanup & Aerodynamic Smoothness'),
  ('51', '20', '20', 'Processes'),
  ('51', '30', '30', 'Materials'),
  ('51', '40', '40', 'Fasteners'),
  ('51', '50', '50', 'Support of Airplane for Repair & Alignment Check Procedures'),
  ('51', '60', '60', 'Control-Surface Balancing'),
  ('51', '70', '70', 'Repairs'),
  ('51', '80', '80', 'Electrical Bonding'),
  ('52', '00', '00', 'General'),
  ('52', '10', '10', 'Passenger / Crew'),
  ('52', '20', '20', 'Emergency Exit'),
  ('52', '30', '30', 'Cargo'),
  ('52', '40', '40', 'Service'),
  ('52', '50', '50', 'Fixed Interior'),
  ('52', '60', '60', 'Entrance Stairs'),
  ('52', '70', '70', 'Monitoring & Operation & Warning'),
  ('52', '80', '80', 'Landing Gear'),
  ('53', '00', '00', 'General (10 through 90 Fuselage Sections)'),
  ('53', '10', '10', 'Main Frame'),
  ('53', '20', '20', 'Auxiliary Structure'),
  ('53', '30', '30', 'Plates-Skin'),
  ('53', '40', '40', 'Attach Fittings'),
  ('53', '50', '50', 'Aerodynamic Fairings'),
  ('53', '60', '60', '[As Required]'),
  ('53', '70', '70', '[As Required]'),
  ('53', '80', '80', '[As Required]'),
  ('53', '90', '90', '[As Required]'),
  ('54', '00', '00', 'General'),
  ('54', '10', '10', 'Nacelle [As Required]'),
  ('54', '20', '20', 'Nacelle [As Required]'),
  ('54', '30', '30', 'Nacelle [As Required]'),
  ('54', '40', '40', 'Nacelle [As Required]'),
  ('54', '50', '50', 'Pylon [As Required]'),
  ('54', '60', '60', 'Pylon [As Required]'),
  ('54', '70', '70', 'Pylon [As Required]'),
  ('54', '80', '80', 'Pylon [As Required]'),
  ('55', '00', '00', 'General'),
  ('55', '10', '10', 'Horizontal Stabilizer / Stabilator Or Canard'),
  ('55', '20', '20', 'Elevator'),
  ('55', '30', '30', 'Vertical Stabilizer'),
  ('55', '40', '40', 'Rudder'),
  ('56', '00', '00', 'General'),
  ('56', '10', '10', 'Flight Compartment'),
  ('56', '20', '20', 'Passenger Compartment'),
  ('56', '30', '30', 'Door'),
  ('56', '40', '40', 'Inspection & Observation'),
  ('57', '00', '00', 'General'),
  ('57', '10', '10', 'Center Wing'),
  ('57', '20', '20', 'Outer Wing'),
  ('57', '30', '30', 'Wing Tip'),
  ('57', '40', '40', 'Leading Edge & Leading Edge Devices'),
  ('57', '50', '50', 'Trailing Edge & Trailing Edge Devices'),
  ('57', '60', '60', 'Ailerons & Elevons'),
  ('57', '70', '70', 'Spoilers'),
  ('57', '80', '80', '[As Required]'),
  ('57', '90', '90', 'Wing Folding System'),
  ('60', '00', '00', 'General'),
  ('61', '00', '00', 'General'),
  ('61', '10', '10', 'Propeller Assembly'),
  ('61', '20', '20', 'Controlling'),
  ('61', '30', '30', 'Braking'),
  ('61', '40', '40', 'Indicating'),
  ('61', '50', '50', 'Propulsor Duct'),
  ('62', '00', '00', 'General'),
  ('62', '10', '10', 'Rotor Blades'),
  ('62', '20', '20', 'Rotor Head(S)'),
  ('62', '30', '30', 'Rotor Shaft(S) / Swashplate Assembly(Ies)'),
  ('62', '40', '40', 'Indicating'),
  ('63', '00', '00', 'General'),
  ('63', '10', '10', 'Engine / Gearbox Couplings'),
  ('63', '20', '20', 'Gearbox(es)'),
  ('63', '30', '30', 'Mounts, Attachments'),
  ('63', '40', '40', 'Indicating'),
  ('64', '00', '00', 'General'),
  ('64', '10', '10', 'Rotor Blades'),
  ('64', '20', '20', 'Rotor Head'),
  ('64', '30', '30', '[Unassigned]'),
  ('64', '40', '40', 'Indicating'),
  ('65', '00', '00', 'General'),
  ('65', '10', '10', 'Shafts'),
  ('65', '20', '20', 'Gearboxes'),
  ('65', '30', '30', '[Unassigned]'),
  ('65', '40', '40', 'Indicating'),
  ('66', '00', '00', 'General'),
  ('66', '10', '10', 'Rotor Blades'),
  ('66', '20', '20', 'Tail Pylon'),
  ('66', '30', '30', 'Controls & Indicating'),
  ('67', '00', '00', 'General'),
  ('67', '10', '10', 'Rotor Control'),
  ('67', '20', '20', 'Anti-Torque Rotor Control (Yaw Control)'),
  ('67', '30', '30', 'Servo-Control System'),
  ('70', '00', '00', 'General'),
  ('71', '00', '00', 'General'),
  ('71', '10', '10', 'Cowling'),
  ('71', '20', '20', 'Mounts'),
  ('71', '30', '30', 'Fire seals & Shrouds'),
  ('71', '40', '40', 'Attach Fittings'),
  ('71', '50', '50', 'Electrical Harness'),
  ('71', '60', '60', 'Engine Air Intakes'),
  ('71', '70', '70', 'Engine Drains'),
  ('72-R', '00-1', '00', 'General'),
  ('72-R', '00-2', '00', 'General'),
  ('72-R', '10-1', '10', 'Reduction Gear & Shaft (Turboprop &/Or Front Mounted Driven Propulsor)'),
  ('72-R', '10-2', '10', 'Front Section'),
  ('72-R', '20-1', '20', 'Power Section'),
  ('72-R', '20-2', '20', 'Air Inlet Section'),
  ('72-R', '30-1', '30', 'Cylinder Section'),
  ('72-R', '30-2', '30', 'Compressor Section'),
  ('72-R', '40-1', '40', 'SuperCharger Section'),
  ('72-R', '40-2', '40', 'Combustion Section'),
  ('72-R', '50-1', '50', 'Turbine Section'),
  ('72-R', '50-2', '50', 'Lubrication'),
  ('72-R', '60', '60', 'Accessory Drives'),
  ('72-R', '70', '70', 'By-Pass Section'),
  ('72-R', '80', '80', 'Propulsor Section (Rear Mounted)'),
  ('72-T', '00-1', '00', 'General'),
  ('72-T', '00-2', '00', 'General'),
  ('72-T', '10-1', '10', 'Reduction Gear & Shaft (Turboprop &/Or Front Mounted Driven Propulsor)'),
  ('72-T', '10-2', '10', 'Front Section'),
  ('72-T', '20-1', '20', 'Power Section'),
  ('72-T', '20-2', '20', 'Air Inlet Section'),
  ('72-T', '30-1', '30', 'Cylinder Section'),
  ('72-T', '30-2', '30', 'Compressor Section'),
  ('72-T', '40-1', '40', 'SuperCharger Section'),
  ('72-T', '40-2', '40', 'Combustion Section'),
  ('72-T', '50-1', '50', 'Turbine Section'),
  ('72-T', '50-2', '50', 'Lubrication'),
  ('72-T', '60', '60', 'Accessory Drives'),
  ('72-T', '70', '70', 'By-Pass Section'),
  ('72-T', '80', '80', 'Propulsor Section (Rear Mounted)'),
  ('73', '00', '00', 'General'),
  ('73', '10', '10', 'Distribution'),
  ('73', '20', '20', 'Controlling'),
  ('73', '30', '30', 'Indicating'),
  ('74', '00', '00', 'General'),
  ('74', '10', '10', 'Electrical Power Supply'),
  ('74', '20', '20', 'Distribution'),
  ('74', '30', '30', 'Switching'),
  ('75', '00', '00', 'General'),
  ('75', '10', '10', 'Engine Anti-Icing'),
  ('75', '20', '20', 'Engine Cooling'),
  ('75', '30', '30', 'Compressor Control'),
  ('75', '40', '40', 'Indicating'),
  ('76', '00', '00', 'General'),
  ('76', '10', '10', 'Power Control'),
  ('76', '20', '20', 'Emergency Shutdown'),
  ('77', '00', '00', 'General'),
  ('77', '10', '10', 'Power'),
  ('77', '20', '20', 'Temperature'),
  ('77', '30', '30', 'Analyzers'),
  ('77', '40', '40', 'Integrated Engine Instrument Systems'),
  ('78', '00', '00', 'General'),
  ('78', '10', '10', 'Collector-Nozzle'),
  ('78', '20', '20', 'Noise Suppressor'),
  ('78', '30', '30', 'Thrust Reverser'),
  ('78', '40', '40', 'Supplemental Air'),
  ('79', '00', '00', 'General'),
  ('79', '10', '10', 'Storage'),
  ('79', '20', '20', 'Distribution'),
  ('79', '30', '30', 'Indicating'),
  ('80', '00', '00', 'General'),
  ('80', '10', '10', 'Cranking'),
  ('81', '00', '00', 'General'),
  ('81', '10', '10', 'Power Recovery'),
  ('81', '20', '20', 'Turbo-Supercharger'),
  ('82', '00', '00', 'General'),
  ('82', '10', '10', 'Storage'),
  ('82', '20', '20', 'Distribution'),
  ('82', '30', '30', 'Dumping & Purging'),
  ('82', '40', '40', 'Indicating'),
  ('83', '00', '00', 'General'),
  ('83', '10', '10', 'Drive Shaft Section'),
  ('83', '20', '20', 'Gear Box Section'),
  ('84', '00', '00', 'General'),
  ('84', '10', '10', 'Jet Assist Takeoff'),
  ('91', '00', '00', 'Charts'),
  ('97', '01', '01', 'Zone 100 Fuselage Lower'),
  ('97', '02', '02', 'Zone 200 Fuselage Top'),
  ('97', '03', '03', 'Zone 300 Stabilizers'),
  ('97', '04', '04', 'Zone 400 Nacelles-Pylons'),
  ('97', '05', '05', 'Zone 500 Left Wing'),
  ('97', '06', '06', 'Zone 600 Right Wing'),
  ('97', '07', '07', 'Zone 700 Landing Gear Compartment'),
  ('97', '08', '08', 'Zone 800 Doors'),
  ('97', '09', '09', 'Zone 900 Lavatories & Galleys'),
  ('97', '20', '20', 'Electrical Standard Items/Practices'),
  ('97', '24', '24', 'Air Conditioning-Compression'),
  ('100', '00', '00', 'empty'),
  ('101', '00', '00', 'empty'),
  ('102', '00', '00', 'empty'),
  ('103', '00', '00', 'empty'),
  ('104', '10', '10', 'Technical Training Servicing'),
  ('104', '20', '20', 'Technical Training Familization'),
  ('104', '30', '30', 'Technical Training Maintenance'),
  ('105', '00', '00', 'empty'),
  ('106', '00', '00', 'empty'),
  ('115', '00', '00', 'empty'),
  ('116', '00', '00', 'empty'),
  ('117', '00', '00', 'empty');

-- The original PNG check compared eight bytes with a four-byte prefix.
alter table private.maintenance_attachments drop constraint maintenance_attachments_check,
  add constraint maintenance_attachment_signature check (
    (mime='image/jpeg' and substring(content from 1 for 3)=decode('ffd8ff','hex'))
    or (mime='image/png' and substring(content from 1 for 8)=decode('89504e470d0a1a0a','hex'))
    or (mime='application/pdf' and substring(content from 1 for 5)=decode('255044462d','hex'))
  );

-- Use the same projection for the live preview and the immutable report.
create function private.maintenance_readings(a public.aircraft, engine_count integer, has_apu boolean)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('registration',a.registration,'type',a.aircraft_type,
    'serial',a.serial_number,'owner',a.owner_name,'fuel',a.fuel_on_board,'unit',a.fuel_unit,
    'airframe',a.airframe_total_seconds,'landings',a.airframe_landings,
    'engines',array(select jsonb_build_object('position',n,
      'seconds',to_jsonb(a)->('engine_'||n||'_total_seconds'),
      'cycles',to_jsonb(a)->('engine_'||n||'_cycles'))
      from generate_series(1,engine_count) n order by n),
    'apu',case when has_apu then jsonb_build_object('seconds',a.apu_total_seconds,'cycles',a.apu_cycles) end)
$$;

create function private.maintenance_report_options()
returns jsonb language sql stable security definer set search_path = '' as $$
  with fleet as (
    select a.id,a.registration,private.maintenance_readings(a,m.engine_count,m.apu<>'N') as readings,
      coalesce((
        select b.destination from private.aircraft_logbooks b
        where b.aircraft_id=a.id and b.account_id=a.account_id and b.status in ('Filled','Amended')
        order by b.flown desc,b.timing desc,b.updated_at desc,b.id limit 1
      ),nullif(concat_ws(' / ',p.iata_code,coalesce(p.icao_code,p.ident)),'')) as station
    from private.maintenance_scope() s join public.aircraft a on a.id=s.plane and a.account_id=s.tenant
    join public.aircraft_types m on m.aircraft_type=a.aircraft_type
    left join public.airports p on p.id=a.home_base_airport_id
    where a.status='active' and a.uses_aircraft_logbook
  )
  select jsonb_build_object(
    'reporter',coalesce(nullif(u.full_name,''),nullif(concat_ws(' ',u.first_name,u.last_name),''),'Account user'),
    'fleet',(select jsonb_agg(to_jsonb(f) order by f.registration) from fleet f),
    'chapters',(select jsonb_agg(jsonb_build_object('id',c.id,'code',c.code,'name',c.description,
      'sections',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'code',s.code,'name',s.description)
        order by s.code::int,s.id) from private.ata_sections s where s.chapter_id=c.id),'[]'::jsonb))
      order by c.code::int,c.id) from private.ata_chapters c))
  from public.users u where u.id=auth.uid() and exists(select from fleet)
$$;

-- Accept catalog keys, never client-provided labels. Snapshot the original selection.
create function private.maintenance_ata(chapter_key text, section_key text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  result jsonb;
begin
  if chapter_key is null and section_key is null then return '{}'::jsonb; end if;
  select jsonb_strip_nulls(jsonb_build_object(
    'chapter',c.code,'chapterId',c.id,'chapterName',c.description,
    'section',s.code,'sectionId',s.id,'sectionName',s.description))
    into result from private.ata_chapters c left join private.ata_sections s
      on s.chapter_id=c.id and s.id=section_key
    where c.id=chapter_key and (section_key is null or s.id is not null);
  if not found then raise invalid_parameter_value; end if;
  return result;
end;
$$;

create function private.submit_maintenance_report(plane_id uuid, request_key uuid, reported_on date,
  station_code text, discrepancy text, ata_chapter text, ata_section text, uploads jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.aircraft;
  model public.aircraft_types;
  entry uuid;
  action bigint;
  author text;
  next_serial integer;
  snapshot jsonb;
  ata jsonb;
  original uuid;
  issue_number text;
begin
  if not exists (select from private.maintenance_scope() where plane=plane_id)
    then raise insufficient_privilege; end if;
  select * into strict a from public.aircraft where id=plane_id for update;
  if not exists (select from private.maintenance_scope() where plane=a.id and tenant=a.account_id)
    then raise insufficient_privilege; end if;
  if request_key is null or reported_on is null or not isfinite(reported_on)
    or reported_on>(now() at time zone 'UTC')::date
    or station_code !~ '[^[:space:]]' or discrepancy !~ '[^[:space:]]'
    or coalesce(length(btrim(station_code)),0) not between 1 and 120
    or coalesce(length(btrim(discrepancy)),0) not between 1 and 12000
    or jsonb_typeof(uploads) is distinct from 'array'
    then raise invalid_parameter_value; end if;
  if exists (select from jsonb_array_elements(uploads) f where
      jsonb_typeof(f->'name') is distinct from 'string' or jsonb_typeof(f->'mime') is distinct from 'string'
      or jsonb_typeof(f->'data') is distinct from 'string' or length(f->>'data')>204800
      or position(chr(92) in f->>'name')>0)
    then raise invalid_parameter_value; end if;

  if (select sum(octet_length(decode(f->>'data','base64'))) from jsonb_array_elements(uploads) f)>921600
    then raise check_violation; end if;

  -- Check retries before catalog validation, including legacy reports with codes only.
  select e.id,e.folio,v.id into entry,issue_number,original
    from private.maintenance_entries e join private.maintenance_actions m on m.entry_id=e.id
    join private.maintenance_versions v on v.action_id=m.id and v.version=1
    where e.aircraft_id=a.id and e.reporter=auth.uid() and e.request_id=request_key and m.kind='report';
  if found then
    if not exists (
      select from private.maintenance_entries e join private.maintenance_versions v on v.entry_id=e.id
      where v.id=original and e.write_up=reported_on and e.station=btrim(station_code)
        and v.detail=btrim(discrepancy)
        and coalesce(v.fields->>'chapterId',v.fields->>'chapter') is not distinct from ata_chapter
        and coalesce(v.fields->>'sectionId',v.fields->>'section') is not distinct from ata_section
    ) or (select count(*) from private.maintenance_attachments where version_id=original)<>jsonb_array_length(uploads)
      or exists (
        select f->>'name',f->>'mime',decode(f->>'data','base64') from jsonb_array_elements(uploads) f
        except all
        select filename,mime,content from private.maintenance_attachments where version_id=original
      ) then raise invalid_parameter_value; end if;
    return jsonb_build_object('id',entry,'folio',issue_number);
  end if;
  ata := private.maintenance_ata(ata_chapter,ata_section);
  if not a.uses_aircraft_logbook or a.status<>'active' then raise insufficient_privilege; end if;
  select * into strict model from public.aircraft_types where aircraft_type=a.aircraft_type;
  select coalesce(nullif(full_name,''),nullif(concat_ws(' ',first_name,last_name),''),'Account user')
    into strict author from public.users where id=auth.uid();
  snapshot:=private.maintenance_readings(a,model.engine_count,model.apu<>'N');
  -- Web stores the first unused serial. An import may already have issued a higher folio.
  select greatest(a.maintenance_logbook_starting_number,max(serial)+1) into next_serial
    from private.maintenance_entries where aircraft_id=a.id and prefix=a.maintenance_logbook_prefix;
  insert into private.maintenance_entries(account_id,aircraft_id,prefix,serial,write_up,station,
    reporter,reporter_name,request_id,aircraft_snapshot)
  values(a.account_id,a.id,a.maintenance_logbook_prefix,next_serial,reported_on,btrim(station_code),
    auth.uid(),author,request_key,snapshot) returning id,folio into entry,issue_number;
  insert into private.maintenance_actions(entry_id,kind,actor_id,actor_name,acting_role)
    select entry,'report',auth.uid(),author,
      case when manager then 'manager' when technician then 'technician' else 'pilot' end
    from private.maintenance_scope() where plane=a.id returning id into strict action;
  insert into private.maintenance_versions(entry_id,action_id,version,detail,fields,requested_by,decision)
    values(entry,action,1,btrim(discrepancy),ata,auth.uid(),'original') returning id into original;
  insert into private.maintenance_attachments(version_id,filename,mime,content)
    select original,f->>'name',f->>'mime',decode(f->>'data','base64') from jsonb_array_elements(uploads) f;
  update public.aircraft set maintenance_logbook_starting_number=next_serial+1 where id=a.id;
  return jsonb_build_object('id',entry,'folio',issue_number);
end;
$$;

-- Preserve the original API for callers without files.
create or replace function private.report_maintenance(plane_id uuid, request_key uuid, reported_on date,
  station_code text, discrepancy text, ata_chapter text, ata_section text)
returns uuid language sql security invoker set search_path = '' as $$
  select (private.submit_maintenance_report(plane_id,request_key,reported_on,station_code,discrepancy,
    ata_chapter,ata_section,'[]'::jsonb)->>'id')::uuid
$$;

create or replace function private.maintenance_logbooks(plane_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with scope as materialized (
    select * from private.maintenance_scope() where plane_id is null or plane=plane_id
  ), visible as (
    select e.*,s.manager,s.pilot,s.technician from scope s
    join private.maintenance_entries e on e.aircraft_id=s.plane and e.account_id=s.tenant
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'aircraft',e.aircraft_id,'folio',e.folio,'date',e.write_up,'station',e.station,
    'reporter',e.reporter_name,'snapshot',e.aircraft_snapshot,'detail',r.detail,'ata',r.fields,
    'attachments',coalesce((select jsonb_agg(jsonb_build_object(
      'id',f.id,'name',f.filename,'size',octet_length(f.content)) order by f.filename,f.id)
      from private.maintenance_attachments f where f.version_id=r.version_id),'[]'::jsonb),
    'manager',e.manager,'pilot',e.pilot,'technician',e.technician,
    'status',case when f.voided then 'Voided' when f.closed then 'Closed' else 'Open' end,
    'mwi',not f.voided and coalesce(f.watch>coalesce(f.corrected,0),false),
    'dmi',not f.voided and coalesce(f.deferred>coalesce(f.resolved,0),false),
    'due',case when not f.voided and f.deferred>coalesce(f.resolved,0) then f.deadline end
  ) order by e.write_up desc,e.created_at desc,e.id),'[]'::jsonb)
  from visible e join private.maintenance_current r on r.entry_id=e.id and r.kind='report'
  cross join lateral (
    select bool_or(kind='void') voided, bool_or(kind in ('defer','corrective')) closed,
      max(action_id) filter (where kind='watch') watch,
      max(action_id) filter (where kind='corrective') corrected,
      max(action_id) filter (where kind='defer') deferred,
      max(action_id) filter (where kind='resolve_dmi') resolved,
      (array_agg(due_date order by action_id desc) filter (where kind='defer'))[1] deadline
    from private.maintenance_current where entry_id=e.id
  ) f
$$;

create function private.maintenance_attachment(file_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name',f.filename,'mime',f.mime,'data',encode(f.content,'base64'))
    from private.maintenance_attachments f
    join private.maintenance_current r on r.version_id=f.version_id and r.kind='report'
    join private.maintenance_entries e on e.id=r.entry_id
    join private.maintenance_scope() s on s.plane=e.aircraft_id and s.tenant=e.account_id
    where f.id=file_id
$$;

create function public.maintenance_report_options() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.maintenance_report_options()
$$;
create function public.maintenance_attachment(file_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.maintenance_attachment(file_id)
$$;
create function public.submit_maintenance_report(plane_id uuid, request_key uuid, reported_on date,
  station_code text, discrepancy text, ata_chapter text, ata_section text, uploads jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.submit_maintenance_report(plane_id,request_key,reported_on,station_code,discrepancy,
    ata_chapter,ata_section,uploads)
$$;

revoke all on function private.maintenance_readings(public.aircraft,integer,boolean),
  private.maintenance_ata(text,text) from public,anon,authenticated,service_role;
revoke all on function public.maintenance_report_options(),
  private.maintenance_report_options(),
  public.maintenance_attachment(uuid),
  private.maintenance_attachment(uuid),
  public.submit_maintenance_report(uuid,uuid,date,text,text,text,text,jsonb),
  private.submit_maintenance_report(uuid,uuid,date,text,text,text,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.maintenance_report_options(),
  private.maintenance_report_options(),
  public.maintenance_attachment(uuid),
  private.maintenance_attachment(uuid),
  public.submit_maintenance_report(uuid,uuid,date,text,text,text,text,jsonb),
  private.submit_maintenance_report(uuid,uuid,date,text,text,text,text,jsonb)
  to authenticated;
