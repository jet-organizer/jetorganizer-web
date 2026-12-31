import type { Attachment } from "@/features/crew/models/record";
import type { CountKey } from "@/features/users/models/pilot-activity";

export const operations = ["draft", "close", "request", "approve", "reject", "void"] as const;
export type Operation = typeof operations[number];
export type Status = "Pending" | "Incomplete" | "Filled" | "Amended" | "Voided";
export const clocks = ["out", "off", "on", "in"] as const;
export const quantities = ["distance", "apu_minutes", "apu_cycles", "fuel_off", "fuel_on", "uplift_amount", "engine_run"] as const;
export type Values = Partial<Record<CountKey | typeof quantities[number] | "uplift" | "fuel_before" | "fuel_used" | "fuel_correction" | "flight_minutes" | "block_minutes", number>
  & Record<typeof clocks[number] | "flown" | "member" | "remark" | "uplift_date" | "uplift_unit" | "fuel_cause", string>> & {
    receipts?: Attachment[];
    // Imported flights can have a verified total without a day/night breakdown.
    landing_total?: number;
  };
type Proposal = { actor: string; data: Values; reason: string };
type Snapshot = {
  version: number; actor: string; name: string | null; pilot: string | null; at: string;
  action: Operation | "import"; status: Status; data: Values; request: Proposal | null; reason: string | null;
};
export type Logbook = {
  event_id: string; route_key: string; revision: string;
  registration: string; aircraft_type: string; scheduled: string; timing: string;
  origin: string; destination: string; pilots: string[]; unit: string; fuel_balance: number; fuel_limit: number; engines: number; apu: boolean;
  write: boolean; manage: boolean; status: Status; number: string | null; version: number;
  details: Values | null; request: Proposal | null; history: Snapshot[];
};

export function flightDate(entry: Logbook) {
  return entry.details?.flown ?? entry.scheduled;
}

function flightClock(entry: Logbook) {
  // Scheduled legs carry "HH:MM UTC · Departure" or "HH:MM UTC · Arrival".
  return entry.details?.out || entry.timing.match(/^((?:[01]\d|2[0-3]):[0-5]\d) UTC\b/)?.[1] || "";
}

const flightOrder = new Intl.Collator("en-US", { numeric: true });

export function compareFlightDates(a: Logbook, b: Logbook) {
  return flightDate(a).localeCompare(flightDate(b))
    || flightClock(a).localeCompare(flightClock(b))
    || flightOrder.compare(a.registration, b.registration)
    || flightOrder.compare(a.number ?? "", b.number ?? "")
    || flightOrder.compare(a.origin, b.origin)
    || flightOrder.compare(a.destination, b.destination)
    || flightOrder.compare(a.route_key, b.route_key);
}

// Round only the display. The aircraft and pilot records use the original minutes.
export function formatFlightDuration(minutes: number) {
  const hours = String(Math.floor(minutes / 60)).padStart(2, "0");
  const remainder = String(minutes % 60).padStart(2, "0");
  return `${hours}:${remainder} · ${(minutes / 60).toFixed(2)} h`;
}

export function timing(values: Values) {
  if (!clocks.some(key => values[key])) return {};
  const minutes: number[] = [];
  for (const key of clocks) {
    const clock = values[key];
    if (!clock || !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) return null;
    const [h, m] = clock.split(":").map(Number);
    const t = h * 60 + m;
    minutes.push(t < (minutes.at(-1) ?? 0) ? t + 1440 : t);
  }
  const [out, off, on, end] = minutes;
  if (on <= off || end < on || end - out >= 1440) return null;
  return { block_minutes: end - out, flight_minutes: on - off };
}

export function landings(v: Values | null) {
  return v?.landing_total ?? ((v?.landing_day ?? 0) + (v?.landing_night ?? 0));
}

export function impact(before: Values | null, after: Values | null) {
  const fuel = (v: Values | null) => (v?.uplift ?? 0) + (v?.fuel_on ?? 0) - (v?.fuel_off ?? 0) - (v?.fuel_correction ?? 0);
  return {
    minutes: (after?.flight_minutes ?? 0) - (before?.flight_minutes ?? 0),
    landings: landings(after) - landings(before),
    cycles: Number(!!after) - Number(!!before),
    apu: (after?.apu_minutes ?? 0) - (before?.apu_minutes ?? 0),
    apuCycles: (after?.apu_cycles ?? 0) - (before?.apu_cycles ?? 0),
    fuel: Math.round((fuel(after) - fuel(before)) * 100) / 100,
  };
}

export const fuelCauses = ["Long APU Usage", "Long Taxi", "Maintenance Engine Run", "Unknown"];
export const upliftUnits = (unit: string) => Array.from(new Set([unit, "GL", "IMP GL", "LTS"]));

// Work in hundredths and exact volume ratios so ties round just once, as in PostgreSQL numeric.
export function convertUplift(amount: number, from: string, to: string) {
  if (from === to) return amount;
  if (!Number.isFinite(amount) || amount < 0 || !upliftUnits(to).includes(from)) return NaN;
  const volume = from === "IMP GL" ? 4546090000 : from === "LTS" ? 1000000000 : 3785411784;
  let numerator = BigInt(Math.round(amount * 100)) * BigInt(volume);
  let denominator = BigInt(3785411784);
  if (to !== "GL") {
    numerator *= BigInt(67);
    denominator *= BigInt(10);
    if (to === "KG") {
      numerator *= BigInt(45359237);
      denominator *= BigInt(100000000);
    }
  }
  return Number((numerator + denominator / BigInt(2)) / denominator) / 100;
}

export function fuelFigures(v: Values, entry: Pick<Logbook, "fuel_balance" | "unit">): Values {
  if (v.uplift_amount == null && v.fuel_off == null && v.fuel_on == null) return {};
  const uplift = v.uplift_amount == null ? undefined :
    convertUplift(v.uplift_amount, v.uplift_unit ?? entry.unit, entry.unit);
  const figures: Values = { fuel_before: entry.fuel_balance };
  if (uplift != null) figures.uplift = uplift;
  const round = (n: number) => Math.round(n * 100) / 100;
  if (v.fuel_off != null) {
    figures.fuel_correction = round(entry.fuel_balance + (uplift ?? 0) - v.fuel_off);
    if (v.fuel_on != null) figures.fuel_used = round(v.fuel_off - v.fuel_on);
  }
  return figures;
}

export function readLogbook(form: FormData, entry?: Logbook): Values {
  const v: Values = {};
  for (const key of ["flown", "member", "remark", "uplift_date", "uplift_unit", "fuel_cause", ...clocks] as const) {
    const value = String(form.get(key) ?? "").trim();
    if (value) v[key] = value;
  }
  for (const key of [...quantities, "takeoff_day", "takeoff_night", "landing_day", "landing_night"] as const) {
    const value = String(form.get(key) ?? "").trim();
    if (value) v[key] = Number(value);
  }
  if (v.uplift_amount == null) delete v.uplift_unit;
  return entry ? { ...v, ...fuelFigures(v, entry) } : v;
}

export function validateClose(v: Values, today: string, entry?: Logbook) {
  if (!v.member) return "Select the pilot flying at landing.";
  if (!v.flown || v.flown > today) return "Choose a flight date on or before today (UTC).";
  if (!(Number(v.landing_day) + Number(v.landing_night) > 0)) return "Enter at least one landing.";
  if (v.takeoff_day == null || v.takeoff_night == null) return "Enter both takeoff counts, including zeros.";
  if (!timing(v)) return "Enter all four UTC times in order for a flight under 24 hours, or leave all four blank.";
  if (v.fuel_off != null || v.fuel_on != null || v.uplift != null) {
    if (v.fuel_off == null || v.fuel_on == null || v.fuel_off < v.fuel_on)
      return "Enter both fuel readings. Fuel on cannot exceed fuel off.";
  }
  const legacy = entry?.version && entry.details?.uplift_amount == null &&
    entry.details?.uplift === v.uplift && v.uplift_unit === entry.unit && !entry.details?.uplift_date;
  if (entry && (v.uplift_amount ?? 0) > 0 && !v.uplift_date && !legacy)
    return "Choose the date fuel was uplifted.";
  if (v.uplift_date && !(Number(v.uplift_amount) > 0)) return "Enter the uplift amount or clear the uplift date.";
  if (entry && (v.fuel_correction ?? 0) > entry.fuel_limit && !v.fuel_cause)
    return "Choose a cause for the fuel correction.";
  if ((v.remark?.length ?? 0) > 1000) return "Keep remarks within 1,000 characters.";
}
