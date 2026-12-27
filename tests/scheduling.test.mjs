import { contrastingText } from "../shared/ui/contrasting-text.ts";
import { canPreviewSchedule } from "../features/scheduling/models/visibility.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { dashboardLinks, visibleLinks } from "../features/dashboard/navigation.ts";
import {
  format,
  itemsForDay,
  mirror,
  move,
  newLeg,
  period,
  shift,
  validDate,
  validate,
} from "../features/scheduling/models/calendar.ts";

const planes = [{ id: "jet", registration: "AM900", type: "A320", color: "#123456" }];
const journey = {
  kind: "Flight",
  plane: "jet",
  start: "2026-04-13",
  end: "2026-04-16",
  legs: [
    { date: "2026-04-13", time: "02:00", from: "BRM", to: "CCS" },
    { date: "2026-04-16", time: "02:00", from: "CCS", to: "BRM" },
  ],
};

test("Scheduling does not inherit directory or aircraft visibility", () => {
  const has = (users, aircraft, schedule) =>
    visibleLinks(dashboardLinks, "hidden", users, aircraft, schedule).some((l) => l.href === "/app/scheduling");
  assert.equal(has(false, false, true), true);
  assert.equal(has(true, true, false), false);
});

test("Sunday-first views use UTC across DST, year and month boundaries", () => {
  assert.deepEqual(period("2026-03-08", "Day"), ["2026-03-08"]);
  assert.equal(period("2026-03-11", "Week")[0], "2026-03-08");
  assert.equal(period("2026-11-01", "Week")[6], "2026-11-07");
  assert.equal(period("2026-04-13", "Month").length, 42);
  assert.equal(period("2026-04-13", "Month")[0], "2026-03-29");
  assert.equal(move("2026-01-31", "Month", 1), "2026-02-01");
  assert.equal(move("2026-01-01", "Day", -1), "2025-12-31");
  assert.equal(shift("2028-02-28", 1), "2028-02-29");
  assert.equal(validDate("2026-02-29"), false);
  assert.equal(format("2026-04-13"), "Apr 13, 2026");
});

test("AM900 matches Bubble on April 13–16, including full days away", () => {
  const read = (day) => itemsForDay("2026-04-" + day, [journey], planes);
  assert.deepEqual(read(12), []);
  assert.equal(read(13)[0].time, "02:00");
  assert.equal(read(13)[0].label, "BRM–CCS / AM900");
  assert.equal(read(13)[0].color, "#123456");
  for (const day of [14, 15]) {
    assert.equal(read(day)[0].label, "AM900 located at CCS");
    assert.equal(read(day)[0].color, "#e6f8fe");
    assert.equal(read(day)[0].time, "00:00");
  }
  assert.equal(read(16)[0].label, "CCS–BRM / AM900");
  assert.deepEqual(read(17), []);
  assert.deepEqual(itemsForDay("2026-04-13", [journey], []), []);
});

test("Multi-leg stays follow the last destination and never mask same-day flights", () => {
  const trip = {
    ...journey,
    legs: [
      journey.legs[0],
      { date: "2026-04-13", time: "23:45", from: "CCS", to: "MIA" },
      { ...journey.legs[1], from: "MIA" },
    ],
  };
  assert.deepEqual(
    itemsForDay(trip.start, [trip], planes).map((i) => i.time),
    ["02:00", "23:45"],
  );
  assert.equal(itemsForDay("2026-04-14", [trip], planes)[0].label, "AM900 located at MIA");
});

test("Round trips mirror airports and preserve return timing and optional details", () => {
  const out = { ...newLeg("2026-12-28"), from: { id: 3622 }, to: { id: 3685 }, time: "15:45" };
  const back = {
    ...newLeg("2026-12-30"),
    time: "15:30",
    reference: "Arrival",
    passengers: [{ email: "qa@example.com" }],
  };
  const trip = mirror({ trip: "Round trip", legs: [out, back], crew: [] });
  assert.deepEqual(trip.legs[1], { ...back, from: out.to, to: out.from });
  const check = (patch) =>
    validate({ kind: "Flight", details: { ...trip, legs: [out, { ...trip.legs[1], ...patch }] } });
  assert.equal(check({}), null);
  assert.match(check({ date: "2026-12-28" }), /chronological/);
  assert.match(check({ time: "12:17" }), /date and time/);
  assert.match(check({ to: null }), /both airports/);
  assert.match(check({ requirements: [{ type: "Hotel", description: " " }] }), /description/);
});

test("Maintenance stays red on every day regardless of aircraft color", () => {
  const work = {
    kind: "Maintenance",
    plane: "jet",
    start: "2026-12-28",
    end: shift("2026-12-28", 2),
    title: "QA",
  };
  assert.equal(work.end, "2026-12-30");
  assert.equal(itemsForDay("2026-12-29", [work], planes)[0].label, "AM900 / A320 / QA");
  for (const day of [work.start, "2026-12-29", work.end]) {
    for (const color of ["#000000", "#d1df11"]) {
      const [item] = itemsForDay(day, [work], [{ ...planes[0], color }]);
      assert.equal(item.category, "Maintenance");
      assert.equal(item.color, "#dc2626");
    }
  }
  assert.deepEqual(itemsForDay("2026-12-31", [work], planes), []);
  assert.ok(validate({ kind: work.kind, details: { title: "QA", start: work.start, days: "0" } }));
});

test("Only a JetOrg superadmin can preview Scheduling in an authenticated development session", () => {
  const admin = { type: "jetorg", level: "superadmin" };
  assert.equal(canPreviewSchedule(admin, "development"), true);
  assert.equal(canPreviewSchedule(admin, "production"), false);
  assert.equal(canPreviewSchedule({ ...admin, level: "reader" }, "development"), false);
  assert.equal(canPreviewSchedule({ type: "account", level: "denied" }, "development"), false);
  assert.equal(canPreviewSchedule({ type: "aircraft_owner", level: "denied" }, "development"), false);
  assert.equal(canPreviewSchedule(undefined, "development"), false);
});

test("Departure and arrival use the current aircraft color while locations stay light blue", () => {
  const trip = {
    ...journey,
    legs: [{ ...journey.legs[0], reference: "Departure" }, { ...journey.legs[1], reference: "Arrival" }],
  };
  for (const color of ["#d1df11", "#2864B1"]) {
    const fleet = [{ ...planes[0], color }];
    const [departure] = itemsForDay(trip.start, [trip], fleet);
    const [arrival] = itemsForDay(trip.end, [trip], fleet);
    assert.equal(departure.category, "Departure");
    assert.equal(arrival.category, "Arrival");
    assert.equal(departure.color, color);
    assert.equal(arrival.color, color);
    assert.equal(itemsForDay("2026-04-15", [trip], fleet)[0].color, "#e6f8fe");
  }
});

test("Schedule text contrasts with light and dark aircraft colors and maintenance red", () => {
  assert.equal(contrastingText("#d1df11"), "#000");
  assert.equal(contrastingText("#e6f8fe"), "#000");
  assert.equal(contrastingText("#dc2626"), "#fff");
  assert.equal(contrastingText("#000000"), "#fff");
});

test("Compact cards keep registration and summary separate from the complete event label", () => {
  const [departure] = itemsForDay(journey.start, [journey], planes);
  assert.equal(departure.summary, "BRM–CCS");
  assert.equal(departure.registration, "AM900");
  assert.equal(departure.time, "02:00");
  const [location] = itemsForDay("2026-04-14", [journey], planes);
  assert.equal(location.summary, "CCS");
  assert.equal(location.label, "AM900 located at CCS");
  const work = { ...journey, kind: "Maintenance", title: "Annual inspection / Check 2" };
  const [maintenance] = itemsForDay(work.start, [work], planes);
  assert.equal(maintenance.summary, work.title);
  assert.equal(maintenance.label, "AM900 / A320 / Annual inspection / Check 2");
});
