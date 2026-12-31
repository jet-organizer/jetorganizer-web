import { compareFlightDates, convertUplift, formatFlightDuration, fuelFigures, impact, readLogbook, timing, validateClose } from "../features/logbooks/logbooks.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { dashboardNavigation, dashboardLinks, visibleLinks } from "../features/dashboard/navigation.ts";

const leg = {
  scheduled: "2026-12-28", timing: "12:00 UTC · Departure", registration: "TEST-LB-28Q",
  origin: "KMIA", destination: "KFLL", route_key: "1:2:1", number: null, details: null,
};

test("Date (UTC) orders imported and new flights across pages independently of event IDs", () => {
  const sequence = [9, 2, 3, 7, 5, 6, 1, 4, 10, 8];
  const rows = sequence.map((hour, index) => ({
    ...leg, event_id: `00000000-0000-4000-8000-00000000000${index}`,
    route_key: hour <= 5 ? "history" : leg.route_key,
    number: `FLT-000${30 + hour}`, details: { flown: leg.scheduled, out: String(hour).padStart(2, "0") + ":00" },
  }));
  const snapshot = structuredClone(rows);
  for (const loaded of [rows, rows.toReversed()]) {
    const newest = loaded.toSorted((a, b) => -compareFlightDates(a, b)).map(row => row.number);
    assert.deepEqual(newest.slice(0, 5), ["FLT-00040", "FLT-00039", "FLT-00038", "FLT-00037", "FLT-00036"]);
    assert.deepEqual(newest.slice(5), ["FLT-00035", "FLT-00034", "FLT-00033", "FLT-00032", "FLT-00031"]);
    assert.deepEqual(loaded.toSorted(compareFlightDates).map(row => row.number), newest.toReversed());
  }
  assert.deepEqual(rows, snapshot);
});

test("actual date and OUT take priority over schedule, including midnight and overnight flights", () => {
  const first = { ...leg, number: "FLT-00041", details: { flown: leg.scheduled, out: "00:00" } };
  const last = { ...leg, number: "FLT-00042", details: { flown: leg.scheduled, out: "23:42", in: "23:58" } };
  const overnight = { ...leg, number: "FLT-00040", details: { flown: leg.scheduled, out: "23:59", in: "00:05" } };
  const next = { ...leg, details: { flown: "2026-12-29", out: "00:06" } };
  const draft = { ...leg, timing: "08:30 UTC · Arrival", details: { flown: leg.scheduled } };
  assert.deepEqual([next, last, leg, draft, overnight, first].toSorted(compareFlightDates),
    [first, draft, leg, last, overnight, next]);
});

test("equal or missing clocks use aircraft, numeric folio and route including repeated unnumbered legs", () => {
  const earlier = { ...leg, number: "FLT-99999" };
  const later = { ...leg, number: "FLT-100000" };
  const repeat = { ...leg, route_key: "1:2:10" };
  const unknown = { ...leg, timing: "" };
  const other = { ...leg, registration: "Z-TEST" };
  assert.deepEqual([later, other, repeat, earlier, leg, unknown].toSorted(compareFlightDates),
    [unknown, leg, repeat, earlier, later, other]);
  assert.ok(compareFlightDates({ ...earlier, timing: "" }, { ...later, timing: "" }) < 0);
});

test("historical and new durations round only for display", () => {
  for (const [minutes, display] of [
    [34, "00:34 · 0.57 h"], [20, "00:20 · 0.33 h"], [16, "00:16 · 0.27 h"],
    [12, "00:12 · 0.20 h"], [14, "00:14 · 0.23 h"], [0, "00:00 · 0.00 h"],
    [60, "01:00 · 1.00 h"], [1439, "23:59 · 23.98 h"],
  ]) assert.equal(formatFlightDuration(minutes), display);
  const leg = timing({ out: "19:10", off: "19:12", on: "19:26", in: "19:30" });
  assert.deepEqual(leg, { block_minutes: 20, flight_minutes: 14 });
  assert.equal(impact(null, leg).minutes, 14);
});

test("Logbook submenu, search and chat agree independently of schedule preview", () => {
  const items = dashboardNavigation.find(group => group.label === "Flight Ops").items;
  for (const [menu, expected] of [
    ["hidden", []],
    ["owner", ["/app/logbooks/aircraft"]],
    ["account", ["/app/logbooks/aircraft", "/app/logbooks/maintenance"]],
  ]) {
    const links = visibleLinks(dashboardLinks, "hidden", false, false, true, menu);
    assert.deepEqual(links.map(x => x.href).filter(x => x.startsWith("/app/logbooks/")), expected);
    const group = visibleLinks(items, "hidden", false, false, true, menu).find(x => x.label === "Logbooks");
    assert.deepEqual(group?.children.map(x => x.href) ?? [], expected);
  }
});


test("Draft values preserve blanks and zeros. Closing requires a pilot, date and landing.", () => {
  const form = new FormData();
  for (const key of ["takeoff_day", "takeoff_night", "landing_day", "landing_night"]) form.set(key, "0");
  form.set("distance", "");
  form.set("flown", "2026-12-27");
  const draft = readLogbook(form);
  assert.equal(draft.distance, undefined);
  assert.equal(draft.takeoff_day, 0);
  assert.match(validateClose(draft, draft.flown), /pilot/);
  const flight = { ...draft, member: "pilot" };
  assert.match(validateClose(flight, draft.flown), /landing/);
  flight.landing_night = 1;
  assert.match(validateClose(flight, "2026-12-26"), /date/);
  assert.equal(validateClose(flight, draft.flown), undefined);
  assert.match(validateClose({ ...flight, fuel_on: 100 }, draft.flown), /fuel/);
});

test("UTC times distinguish airborne and block time across midnight", () => {
  const flight = { out: "23:50", off: "23:53", on: "00:05", in: "00:08" };
  assert.deepEqual(timing(flight), { flight_minutes: 12, block_minutes: 18 });
  assert.equal(timing({ ...flight, on: "00:12" }), null);
  assert.equal(timing({ ...flight, on: "24:00" }), null);
  assert.equal(timing({ off: "13:10" }), null);
});

test("Amendments apply differences, voids undo only the latest credit", () => {
  const flight = { flight_minutes: 12, landing_day: 2, apu_cycles: 1, apu_minutes: 15,
    fuel_off: 3670, fuel_on: 2900, uplift: 670 };
  const revised = { ...flight, landing_day: 3, flight_minutes: 15, fuel_on: 2880 };
  assert.deepEqual(impact(flight, revised), { minutes: 3, landings: 1, cycles: 0, apu: 0, apuCycles: 0, fuel: -20 });
  const close = impact(null, flight), change = impact(flight, revised), cancel = impact(revised, null);
  for (const key of Object.keys(close)) assert.equal(close[key] + change[key] + cancel[key], 0);
});

test("Uplifts use US gallons as the reference and round only the final amount", () => {
  assert.equal(convertUplift(100, "GL", "LB"), 670);
  assert.equal(convertUplift(100, "IMP GL", "LB"), 804.64);
  assert.equal(convertUplift(100, "LTS", "LB"), 177);
  assert.equal(convertUplift(100, "GL", "KG"), 303.91);
  assert.equal(convertUplift(100, "LTS", "GL"), 26.42);
  assert.equal(convertUplift(0.05, "GL", "LB"), 0.34);
  assert.equal(convertUplift(13.79, "KG", "KG"), 13.79);
});

test("Fuel on sets the balance even with a correction. Engine runs are explanatory.", () => {
  const form = new FormData();
  const entry = { unit: "LB", fuel_balance: 3010, fuel_limit: 200, version: 0 };
  const today = "2026-12-28";
  for (const [key, value] of Object.entries({ flown: today, member: "pilot", landing_day: 1, landing_night: 0,
    takeoff_day: 1, takeoff_night: 0, uplift_amount: 100, uplift_unit: "GL", fuel_off: 3450, fuel_on: 3000 })) {
    form.set(key, String(value));
  }
  const read = () => readLogbook(form, entry);
  const check = () => validateClose(read(), today, entry);
  assert.match(check(), /uplifted/);
  form.set("uplift_date", today);
  for (const amount of ["3480", "3681"]) {
    form.set("fuel_off", amount);
    assert.equal(check(), undefined);
  }
  form.set("fuel_off", "3479");
  assert.match(check(), /cause/);
  form.set("fuel_off", "3450");
  form.set("fuel_cause", "Maintenance Engine Run");
  form.set("engine_run", "180");
  assert.equal(check(), undefined);
  const closed = read();
  assert.deepEqual(fuelFigures(closed, entry), { fuel_before: 3010, uplift: 670, fuel_correction: 230, fuel_used: 450 });
  assert.equal(impact(null, closed).fuel, -10);
  form.set("fuel_on", "2990");
  assert.equal(impact(closed, read()).fuel, -10);
  assert.equal(impact(read(), null).fuel, 20);
  assert.deepEqual(fuelFigures({}, entry), {});
});
