import type { Airport } from "./airport";

export type Fields = Record<string, string>;
export type AircraftSpec = { engines: number; apu: boolean; piston: boolean };
export type AircraftTarget = { id: string; revision: string };
export type InitialAircraft = AircraftTarget & { fields: Fields; airport: Airport | null };

export function timeGroups(spec: AircraftSpec) {
  return [
    { name: "airframe", column: "airframe", title: "Airframe", countLabel: "Total landings" },
    ...Array.from({ length: spec.engines }, (_, i) => ({
      name: `engine${i + 1}`, column: `engine_${i + 1}`, title: `Engine ${i + 1}`, countLabel: `Engine ${i + 1} cycles`,
    })),
    ...(spec.apu ? [{ name: "apu", column: "apu", title: "APU", countLabel: "APU cycles" }] : []),
  ];
}

const equipmentGroups = {
  ads: "ads", cpdlc: "cpdlc", pbcs: "pbcs", rnav: "rnav", acars: "acars", radio: "radio",
  emergencyRadio: "emergency_radio", survival: "regional_survival", lifeJackets: "life_jackets",
};
const equipmentFields = [
  "basicOperatingWeight", "flightType", "wakeTurbulenceCategory", "selcalId", "survivalRemarks",
  "operatorName", "contactPhone", "contactName", "airborneContact", "transponder", "canMandate",
  "modeSHexCode", "satellitePhone", "standardRadio",
];
const snake = (name: string) => name.replace(/[A-Z]/g, letter => "_" + letter.toLowerCase());
type Dinghy = { number: number; capacity: number | null };
type Equipment = Record<string, unknown> & {
  dinghies?: { entries: Dinghy[]; covered?: string; color?: string };
};

export function readEquipment(fields: Fields) {
  const equipment: Record<string, unknown> = {};
  for (const name of equipmentFields) {
    const value = fields["equipment." + name];
    if (value) equipment[snake(name)] = value;
  }
  for (const [group, column] of Object.entries(equipmentGroups)) {
    const prefix = "equipment." + group + ".";
    const codes = Object.keys(fields).filter(k => k.startsWith(prefix) && fields[k] === "true")
      .map(k => k.slice(prefix.length));
    if (codes.length) equipment[column] = codes;
  }
  if (fields["equipment.dinghiesAvailable"] === "true") {
    const entries: Dinghy[] = [];
    for (let i = 1; i <= 6; i++) {
      const key = "equipment.dinghies." + i;
      if (fields[key + ".available"] === "true") {
        entries.push({ number: i, capacity: numberValue(fields[key + ".capacity"]) });
      }
    }
    equipment.dinghies = { entries, covered: fields["equipment.dinghiesCovered"], color: fields["equipment.dinghiesColor"] };
  }
  return equipment;
}

export function equipmentDefaults(equipment: Equipment) {
  const fields: Fields = {};
  for (const name of equipmentFields) fields["equipment." + name] = String(equipment[snake(name)] ?? "");
  for (const [group, column] of Object.entries(equipmentGroups)) {
    const codes = equipment[column];
    if (Array.isArray(codes)) for (const code of codes) fields[`equipment.${group}.${code}`] = "true";
  }
  const boats = equipment.dinghies;
  if (boats && Array.isArray(boats.entries)) {
    fields["equipment.dinghiesAvailable"] = "true";
    fields["equipment.dinghiesCovered"] = boats.covered ?? "";
    fields["equipment.dinghiesColor"] = boats.color ?? "";
    for (const {number, capacity} of boats.entries) {
      fields[`equipment.dinghies.${number}.available`] = "true";
      fields[`equipment.dinghies.${number}.capacity`] = String(capacity ?? "");
    }
  }
  return fields;
}

function numberValue(value: string, decimal = false) {
  if (!value) return null;
  if (!(decimal ? /^\d+(\.\d{1,2})?$/ : /^\d+$/).test(value) || Number(value) > (decimal ? 999999999999.99 : 2147483647)) {
    throw new Error("Check the numeric fields and enter nonnegative values.");
  }
  return Number(value);
}

// A format switch changes the display only. Each counter keeps its last entered units.
export function changeAircraftTime(fields: Fields, name: string, unit: "Hours" | "Minutes" | "DecimalHours", value: string) {
  const next = { ...fields, [name + unit]: value };
  if (unit === "DecimalHours") {
    next[name + "TimeSource"] = "Decimals";
    const minutes = Math.round(Number(value) * 60);
    next[name + "Hours"] = String(Math.floor(minutes / 60));
    next[name + "Minutes"] = String(minutes % 60);
  } else {
    next[name + "TimeSource"] = "HH:MM";
    const hours = Number(next[name + "Hours"] ?? 0) + Number(next[name + "Minutes"] ?? 0) / 60;
    next[name + "DecimalHours"] = hours.toFixed(2);
  }
  return next;
}

export function initialCounters(fields: Fields, spec: AircraftSpec) {
  const counters: Record<string, number | null> = {};
  for (const { name, column } of timeGroups(spec)) {
    const source = fields[name + "TimeSource"] ?? fields.timeFormat;
    if (source !== "Decimals" && source !== "HH:MM") throw new Error("Check the time format.");
    const hours = numberValue(fields[name + "Hours"]) ?? 0;
    const minutes = numberValue(fields[name + "Minutes"]) ?? 0;
    if (minutes > 59) throw new Error("Minutes must be between 0 and 59.");
    const totalMinutes = hours * 60 + minutes;
    const decimal = numberValue(fields[name + "DecimalHours"], true) ?? 0;
    if (source !== fields.timeFormat) {
      const matches = source === "Decimals"
        ? Math.round(decimal * 60) === totalMinutes
        : Number((totalMinutes / 60).toFixed(2)) === decimal;
      if (!matches || !["Hours", "Minutes", "DecimalHours"].every(unit => Object.hasOwn(fields, name + unit))) {
        throw new Error("Check the aircraft times after changing the time format.");
      }
    }
    counters[column + "_total_seconds"] = source === "Decimals"
      ? Math.round(decimal * 3600)
      : totalMinutes * 60;
    counters[column === "airframe" ? "airframe_landings" : column + "_cycles"] = numberValue(fields[name + "Cycles"]);
  }
  return counters;
}

const editable = {
  owner: "aircraft_owner_id", serialNumber: "serial_number", home_base_airport_id: "home_base_airport_id",
  seats: "seats", schedulingColor: "scheduling_color", fuelOnBoard: "fuel_on_board",
  fuelCorrectionHigh: "fuel_correction_high", maintenanceEmail: "maintenance_email",
  additionalMaintenanceEmail: "additional_maintenance_email", maintenanceContract: "maintenance_contract",
  nextMaintenanceDate: "next_maintenance_date", timeFormat: "time_format",
};
const fixed = {
  type: "aircraft_type", registration: "registration", fuelUnit: "fuel_unit",
  fuelUnitPrice: "fuel_unit_price_usd_per_gallon", aircraftLogbookPrefix: "aircraft_logbook_prefix",
  aircraftLogbookNumber: "aircraft_logbook_starting_number", maintenanceLogbookPrefix: "maintenance_logbook_prefix",
  maintenanceLogbookNumber: "maintenance_logbook_starting_number",
};

export function aircraftDefaults(row: Record<string, unknown>, spec: AircraftSpec) {
  const fields = equipmentDefaults(row.equipment as Equipment);
  for (const [key, column] of Object.entries({...editable, ...fixed})) fields[key] = String(row[column] ?? "");
  fields.useAircraftLogbook = row.uses_aircraft_logbook ? "Yes" : "No";
  for (const { name, column } of timeGroups(spec)) {
    const seconds = Number(row[column + "_total_seconds"] ?? 0);
    const minutes = Math.round(seconds / 60);
    fields[name + "Hours"] = String(Math.floor(minutes / 60));
    fields[name + "Minutes"] = String(minutes % 60);
    fields[name + "DecimalHours"] = (seconds / 3600).toFixed(2);
    fields[name + "Cycles"] = String(row[column === "airframe" ? "airframe_landings" : column + "_cycles"] ?? "");
  }
  return fields;
}

export function aircraftPayload(fields: Fields, spec: AircraftSpec, editing: boolean) {
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email.test(fields.maintenanceEmail ?? "") || (fields.additionalMaintenanceEmail && !email.test(fields.additionalMaintenanceEmail))) {
    throw new Error("Enter valid maintenance email addresses.");
  }
  if (!fields.maintenanceContract || !["HH:MM","Decimals"].includes(fields.timeFormat)
    || !/^#[0-9a-f]{6}$/i.test(fields.schedulingColor)) throw new Error("Check the maintenance, time and color settings.");
  if (["B1", "B2", "U1", "U2"].some(code => fields["equipment.ads." + code] === "true")
    && !fields["equipment.modeSHexCode"]) throw new Error("Enter the Mode S hex code for the selected ADS equipment.");
  const payload: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(editable)) payload[column] = fields[key] || null;
  payload.seats = numberValue(fields.seats) ?? 0;
  payload.home_base_airport_id = numberValue(fields.home_base_airport_id);
  payload.fuel_correction_high = numberValue(fields.fuelCorrectionHigh) ?? 200;
  payload.fuel_on_board = numberValue(fields.fuelOnBoard, true);
  payload.equipment = readEquipment(fields);
  if (editing) return payload;
  if (!fields.registration || !(spec.piston ? ["GL"] : ["LB","KG"]).includes(fields.fuelUnit)) {
    throw new Error("Provide a registration and select the correct fuel unit for this aircraft.");
  }
  if (!["Yes","No"].includes(fields.useAircraftLogbook)) throw new Error("Select a logbook preference.");
  const enabled = fields.useAircraftLogbook === "Yes";
  for (const [key, column] of Object.entries(fixed)) {
    payload[column] = !enabled && key.includes("Logbook") ? null : fields[key] || null;
  }
  payload.registration = fields.registration.toUpperCase();
  payload.fuel_unit_price_usd_per_gallon = numberValue(fields.fuelUnitPrice, true);
  payload.uses_aircraft_logbook = enabled;
  if (enabled) for (const name of ["aircraftLogbook", "maintenanceLogbook"] as const) {
    const n = numberValue(fields[name + "Number"]);
    if (!fields[name + "Prefix"] || !n) throw new Error("Enter both logbook prefixes and positive starting numbers.");
    payload[fixed[`${name}Number`]] = n;
  }
  return { ...payload, ...initialCounters(fields, spec) };
}
