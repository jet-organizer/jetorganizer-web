import test from "node:test";
import assert from "node:assert/strict";
import { assignPosition, currencyStatus } from "../features/scheduling/models/currency.ts";
import { readActivity } from "../features/users/models/pilot-activity.ts";
import { validate } from "../features/scheduling/models/calendar.ts";

const day = "2026-12-28";
const counts = { takeoff_day: 3, takeoff_night: 1, landing_day: 2, landing_night: 1, total: 3 };
const report = {
  type: "A320", configured: true, window: 90, requireSic: false, minimums: { total: 3 },
  checks: [
    { pilot: "a", day, history: true, counts },
    { pilot: "a", day: "2026-12-30", history: true, counts: { ...counts, total: 2 } },
    { pilot: "b", day, history: false, counts: { ...counts, total: 0 } },
  ],
};

test("Positions stay distinct, retain other crew and can promote an unpositioned pilot", () => {
  const flight = { trip: "One way", legs: [], crew: ["a", "c"] };
  const pic = assignPosition(flight, "pic", "a");
  assert.deepEqual(pic.crew, flight.crew);
  assert.equal(assignPosition(pic, "sic", "a"), pic);
  const both = assignPosition(pic, "sic", "b");
  assert.deepEqual(both.crew, ["a", "c", "b"]);
  assert.deepEqual(assignPosition(both, "pic", null).crew, ["c", "b"]);
  assert.deepEqual(assignPosition(both, "pic", "d").crew, ["c", "b", "d"]);
  assert.ok(validate({ kind: "Flight", details: { ...both, sic: "a" } }));
  assert.ok(validate({ kind: "Flight", details: { ...both, pic: "other" } }));
});

test("Each passenger leg checks the PIC at the configured minimum and after activity ages out", () => {
  assert.equal(currencyStatus(report, "pic", "a", day, true).status, "Current");
  const later = currencyStatus(report, "pic", "a", "2026-12-30", true);
  assert.equal(later.status, "Below minimum");
  assert.equal(later.warning, true);
  assert.equal(currencyStatus(report, "pic", "a", "2026-12-30", false).warning, false);
});

test("SIC currency follows account policy. Missing activity never implies current", () => {
  const check = currencyStatus(report, "sic", "b", day, true);
  assert.equal(check.status, "No prior activity");
  assert.equal(check.warning, false);
  assert.equal(currencyStatus({ ...report, requireSic: true }, "sic", "b", day, true).warning, true);
  assert.equal(currencyStatus({ ...report, requireSic: true }, "sic", "b", day, false).warning, false);
  assert.equal(currencyStatus({ type: "A320", configured: false }, "pic", "a", day, true).warning, true);
});

test("Split minimums are independent, and blank controls differ from explicit zero", () => {
  const evaluate = minimums => currencyStatus({ ...report, minimums }, "pic", "a", day, true);
  assert.equal(evaluate({ takeoff_day: 3, landing_night: 2 }).status, "Below minimum");
  assert.equal(evaluate({ takeoff_night: 1, landing_day: 2, landing_night: null }).status, "Current");
  assert.equal(evaluate({ landing_day: null, landing_night: null }).status, "Minimums unavailable");
  assert.equal(evaluate({ total: 0 }).status, "No minimum required");
});

test("Daily totals accept completed external activity and reject invalid dates, sources and counts", () => {
  const form = new FormData();
  for (const [k,v] of Object.entries({ flown: day, type: " a320 ", source: "external", landing_day: 1,
    landing_night: 0, takeoff_day: 0, takeoff_night: 0 })) form.set(k,v);
  const entry = readActivity(form, day).data;
  assert.equal(entry.aircraft_type, "A320");
  assert.equal(entry.landing_day, 1);
  assert.equal(entry.source, "external");
  for (const [key,value] of [["flown","2026-12-29"],["flown","2026-02-29"],["source","plan"],["source","logbook"],
    ["landing_day","0"],["landing_day","-1"],["landing_day","1.5"],["takeoff_night",""]]) {
    const previous = form.get(key);
    form.set(key,value);
    assert.ok(readActivity(form,day).error);
    form.set(key,previous);
  }
});
