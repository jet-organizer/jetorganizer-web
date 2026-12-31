import assert from "node:assert/strict";
import test from "node:test";
import { navigationFor } from "./fixtures/dashboard.mjs";
import { aircraftDefaults, aircraftPayload, changeAircraftTime, initialCounters, timeGroups } from "../features/aircraft/models/aircraft-data.ts";
import { aircraftPath, getDashboardSectionPath } from "../features/dashboard/navigation.ts";

const c172 = { engines: 1, apu: false, piston: true };
const a320 = { engines: 2, apu: true, piston: false };
const fields = {
  registration: "n927jq", type: "C172", owner: "owner", account: "untrusted",
  serialNumber: "9-1843", home_base_airport_id: "3622", seats: "4", schedulingColor: "#1F3E80",
  fuelUnit: "GL", fuelOnBoard: "42.00", fuelUnitPrice: "5.25", fuelCorrectionHigh: "200",
  maintenanceContract: "QA", maintenanceEmail: "jet9@example.com", nextMaintenanceDate: "2027-03-01",
  useAircraftLogbook: "Yes", aircraftLogbookPrefix: "FLT", aircraftLogbookNumber: "7",
  maintenanceLogbookPrefix: "MX", maintenanceLogbookNumber: "19",
  timeFormat: "HH:MM", airframeHours: "12", airframeMinutes: "30", airframeCycles: "9",
  engine1Hours: "12", engine1Minutes: "30", engine1Cycles: "8",
  "equipment.emergencyRadio.UHF": "true", "equipment.ads.B1": "true", "equipment.modeSHexCode": "A1B2C3",
  "equipment.radio.8.33 kHz spacing": "true", "equipment.dinghiesAvailable": "true",
  "equipment.dinghies.2.available": "true", "equipment.dinghies.2.capacity": "4",
  "equipment.dinghiesCovered": "No", "equipment.dinghiesColor": "Yellow",
};
const read = (values = {}) => aircraftPayload({ ...fields, ...values }, c172, false);

test("aircraft and logbook visibility are independent", () => {
  const links = navigationFor({ showAircraft: false, logbooks: "account" }).links;
  assert.ok(!links.some(link => link.href === aircraftPath));
  assert.ok(links.some(link => link.href === "/app/logbooks/aircraft"));
  assert.equal(getDashboardSectionPath(aircraftPath + "/abc/edit"), aircraftPath);
});

test("aircraft details and equipment round-trip without accepting a submitted account", () => {
  const row = read();
  assert.equal(row.registration, "N927JQ");
  assert.equal(row.account_id, undefined);
  assert.equal(row.aircraft_owner_id, "owner");
  assert.equal(row.home_base_airport_id, 3622);
  assert.equal(row.fuel_unit_price_usd_per_gallon, 5.25);
  assert.equal(row.airframe_total_seconds, 45000);
  assert.equal(row.engine_1_total_seconds, 45000);
  assert.equal(row.engine_1_cycles, 8);
  assert.equal(row.airframe_landings, 9);
  assert.equal(row.apu_total_seconds, undefined);
  assert.equal(row.equipment.mode_s_hex_code, "A1B2C3");
  assert.deepEqual(row.equipment.ads, ["B1"]);
  assert.deepEqual(row.equipment.dinghies.entries, [{ number: 2, capacity: 4 }]);
  assert.deepEqual(aircraftPayload(aircraftDefaults(row, c172), c172, false), row);
});

test("separate logbook sequences are cleared when disabled", () => {
  const row = read();
  assert.equal(row.aircraft_logbook_starting_number, 7);
  assert.equal(row.maintenance_logbook_starting_number, 19);
  const disabled = read({ useAircraftLogbook: "No" });
  for (const key of ["aircraft_logbook_prefix","aircraft_logbook_starting_number",
    "maintenance_logbook_prefix","maintenance_logbook_starting_number"]) assert.equal(disabled[key], null);
});

test("decimal times use seconds for all applicable engines and APU", () => {
  const data = initialCounters({timeFormat:"Decimals", engine2DecimalHours:"1.25", apuDecimalHours:"0.01", engine2Cycles:"0"}, a320);
  assert.equal(data.engine_2_total_seconds, 4500);
  assert.equal(data.engine_2_cycles, 0);
  assert.equal(data.apu_total_seconds, 36);
  assert.equal(timeGroups({...a320, engines:3})[3].column, "engine_3");
});

test("switching an A320 to HH:MM preserves each decimal input through creation and editing", () => {
  let input = { ...fields, type: "A320", fuelUnit: "LB", timeFormat: "HH:MM" };
  for (const [name, value, count] of [
    ["airframe", "100.75", "72"], ["engine1", "90.70", "63"], ["engine2", "80.87", "54"], ["apu", "30.01", "41"],
  ]) {
    input = changeAircraftTime(input, name, "DecimalHours", value);
    input[name + "Cycles"] = count;
  }
  assert.equal(input.engine2Minutes, "52");
  assert.equal(input.apuMinutes, "1");
  const row = aircraftPayload(input, a320, false);
  assert.equal(row.time_format, "HH:MM");
  assert.deepEqual(timeGroups(a320).map(({column}) => row[column + "_total_seconds"]), [362700, 326520, 291132, 108036]);
  const reopened = aircraftDefaults(row, a320);
  assert.deepEqual(timeGroups(a320).map(({name}) => reopened[name + "DecimalHours"]), ["100.75", "90.70", "80.87", "30.01"]);
  const update = aircraftPayload({...reopened, timeFormat: "Decimals", seats: "152"}, a320, true);
  assert.equal(update.time_format, "Decimals");
  for (const {column} of timeGroups(a320)) assert.ok(!(column + "_total_seconds" in update));
});

test("only the edited counter changes source when switching back to decimals", () => {
  let input = changeAircraftTime({timeFormat: "Decimals"}, "apu", "DecimalHours", "0.01");
  input = changeAircraftTime(input, "engine2", "DecimalHours", "80.87");
  input = changeAircraftTime(input, "engine2", "Minutes", "1");
  assert.equal(input.engine2DecimalHours, "80.02");
  const result = initialCounters(input, a320);
  assert.equal(result.engine_2_total_seconds, 288060);
  assert.equal(result.apu_total_seconds, 36);
});

test("format changes cannot hide invalid or inconsistent counter inputs", () => {
  const input = changeAircraftTime({timeFormat: "HH:MM"}, "apu", "DecimalHours", "0.01");
  for (const change of [{apuTimeSource: "other"}, {apuDecimalHours: "0.001"}, {apuMinutes: "2"}, {apuMinutes: "60"}]) {
    assert.throws(() => initialCounters({...input, ...change}, a320));
  }
  delete input.apuDecimalHours;
  assert.throws(() => initialCounters(input, a320));
  assert.throws(() => initialCounters(changeAircraftTime({timeFormat: "Decimals", apuHours: "0"}, "apu", "Minutes", "60"), a320));
});

test("invalid quantities, required fields and units fail before insert", () => {
  for (const change of [{airframeMinutes:"60"}, {engine1Cycles:"-1"}, {seats:"2.5"}, {registration:""},
    {maintenanceContract:""}, {maintenanceEmail:"bad"}, {fuelUnit:"KG"}, {aircraftLogbookNumber:"0"},
    {maintenanceLogbookPrefix:""}, {"equipment.modeSHexCode":""}, {fuelUnitPrice:"0.001"}]) assert.throws(() => read(change));
});

test("editing preserves locked identity, counters, pricing and logbook setup", () => {
  const update = aircraftPayload({...fields, seats:"6"}, c172, true);
  assert.equal(update.seats, 6);
  for (const key of ["registration","aircraft_type","fuel_unit","fuel_unit_price_usd_per_gallon",
    "engine_1_total_seconds","airframe_landings","uses_aircraft_logbook","maintenance_logbook_prefix"]) {
    assert.ok(!(key in update));
  }
});
