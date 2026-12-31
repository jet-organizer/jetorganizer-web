import { dailySchedule, dayPosition, flightMarkers } from "../features/scheduling/models/day.ts";
import { aircraftRows } from "../features/scheduling/models/aircraft-rows.ts";
import { contrastingText } from "../shared/ui/contrasting-text.ts";
import { canPreviewSchedule } from "../features/scheduling/models/visibility.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { dashboardLinks, visibleLinks } from "../features/dashboard/navigation.ts";
import {
  changeTrip,
  crewForPlane,
  conflictingEvents,
  fullDaysBetween,
  itinerarySummary,
  itineraryRows,
  maintenanceProgress,
  maintenanceEnd,
  passengerIssue,
  passengersToCopy,
  remainingBytes,
  timingIssue,
  tripWouldLoseData,
  format,
  itemsForDay,
  mirror,
  move,
  newLeg,
  period,
  scheduleFilters,
  scheduleQuery,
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

test("calendar history retains the date, view and valid filters without event details", () => {
  const fleet = [{ id: "one", owner: "A" }, { id: "two", owner: "B" }];
  const query = scheduleQuery("2026-12-31", "Week", "A", "one");
  assert.equal(query, "?date=2026-12-31&view=Week&owner=A&aircraft=one");
  assert.equal(scheduleQuery("2027-01-01", "Day", "all", "all"), "?date=2027-01-01&view=Day");
  const restored = scheduleFilters({ isAccount: true, planes: fleet }, new URLSearchParams(query));
  assert.deepEqual(restored, { owner: "A", plane: "one", planes: [fleet[0]] });
});

test("restored filters only select aircraft in the current fleet and owner scope", () => {
  const a = { id: "one", owner: "A" };
  const b = { id: "two", owner: "B" };
  const restore = (isAccount, planes, query) => scheduleFilters({ isAccount, planes }, new URLSearchParams(query));
  assert.deepEqual(restore(true, [b], "owner=A&aircraft=one"), { owner: "all", plane: "all", planes: [b] });
  assert.deepEqual(restore(true, [a, b], "owner=A&aircraft=two"), { owner: "A", plane: "all", planes: [a] });
  assert.deepEqual(restore(false, [b], "owner=A&aircraft=two"), { owner: "all", plane: "two", planes: [b] });
  assert.deepEqual(restore(false, [], "aircraft=two"), { owner: "all", plane: "all", planes: [] });
});

test("Aircraft selection limits pilots by registration and other crew by owner", () => {
  const crew = [
    { id: "pilot", owner: null, aircraft: ["one"] },
    { id: "unassigned", owner: "A", aircraft: [] },
    { id: "local", owner: "A", aircraft: ["one", "two"] },
    { id: "other", owner: "B", aircraft: ["one"] },
    { id: "technician", owner: "A", aircraft: null },
  ];
  assert.deepEqual(crewForPlane(crew), []);
  const options = id => crewForPlane(crew, { id, owner: "A" }).map(member => member.id);
  assert.deepEqual(options("one"), ["pilot", "local", "technician"]);
  assert.deepEqual(options("two"), ["local", "technician"]);
  assert.deepEqual(options("three"), ["technician"]);
});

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

test("Untouched multi-leg times produce visible noon departures and a full day in Boston", () => {
  const airports = ["JFK", "MIA", "BOS", "JFK"].map(iata_code => ({ id: iata_code, iata_code }));
  const legs = ["28", "29", "31"].map((day, i) => ({
    ...newLeg("2026-12-" + day), from: airports[i], to: airports[i + 1],
  }));
  const payload = { kind: "Flight", details: { trip: "Multi-leg", crew: [], legs } };
  assert.equal(validate(payload), null);
  assert.equal(itinerarySummary(legs), "JFK → MIA → BOS → JFK");
  const entry = {
    ...journey, start: legs[0].date, end: legs[2].date,
    legs: legs.map(leg => ({ ...leg, from: leg.from.iata_code, to: leg.to.iata_code })),
  };
  for (const leg of legs) {
    assert.equal(leg.time, "12:00");
    assert.deepEqual(itemsForDay(leg.date, [entry], planes).map(item => item.time), ["12:00"]);
  }
  assert.equal(itemsForDay("2026-12-30", [entry], planes)[0].label, "AM900 located at BOS");
  for (const time of ["", "12:17"]) {
    legs[1].time = time;
    assert.match(validate(payload), /Leg 2 .*15-minute/);
  }
  legs[1].time = "12:15";
  assert.equal(validate(payload), null);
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

function weekRows(date, entries, fleet = planes) {
  const cells = period(date, "Week").map((day) => ({ day, items: itemsForDay(day, entries, fleet) }));
  return aircraftRows(cells, fleet);
}

test("The aircraft grid keeps the fleet order despite changing daily times and merges full days away", () => {
  const fleet = [{ id: "other", registration: "N100EX" }, ...planes, { id: "idle" }];
  const inspection = {
    id: "service", kind: "Maintenance", plane: "other", start: journey.start, end: "2026-04-14",
  };
  const rows = weekRows(journey.start, [
    { ...journey, id: "trip" }, inspection,
    { ...journey, id: "local", plane: "other", start: journey.end, legs: [journey.legs[1]] },
  ], fleet);
  assert.deepEqual(rows.map((row) => row.plane.id), ["other", "jet"]);
  assert.deepEqual(rows[0].bars.map((bar) => [bar.entry.id, bar.start, bar.end]), [
    ["service", 1, 2], ["local", 4, 4],
  ]);
  assert.equal(rows[0].bars[0].segments.length, 1);
  assert.deepEqual(rows[1].bars[0].segments.map((s) => [s.start, s.end, s.items[0].summary]), [
    [1, 1, "BRM–CCS"], [2, 3, "CCS"], [4, 4, "CCS–BRM"],
  ]);
  assert.deepEqual(weekRows(journey.start, [inspection], planes), []);
});

test("The aircraft grid stacks same-day legs and keeps overlapping and adjacent trips separate", () => {
  const leg = journey.legs[0];
  const local = { ...journey, id: "local", end: leg.date, legs: [leg, { ...leg, time: "16:00" }] };
  const nextDay = shift(leg.date, 1);
  const [row] = weekRows(leg.date, [
    local,
    { ...local, id: "overlap", legs: [{ ...leg, time: "18:30" }] },
    { ...local, id: "next", start: nextDay, end: nextDay, legs: [{ ...leg, date: nextDay }] },
  ]);
  assert.deepEqual(row.bars.map((bar) => bar.entry.id), ["local", "overlap", "next"]);
  assert.deepEqual(row.bars[0].segments[0].items.map((item) => item.time), ["02:00", "16:00"]);
});

test("The aircraft grid splits a continuous trip at the week boundary without losing the destination", () => {
  const end = "2026-04-21";
  const trip = { ...journey, id: "trip", end, legs: [journey.legs[0], { ...journey.legs[1], date: end }] };
  const [first] = weekRows(trip.start, [trip]);
  const [second] = weekRows(end, [trip]);
  assert.deepEqual(first.bars[0].segments.map((s) => [s.start, s.end]), [[1, 1], [2, 6]]);
  assert.deepEqual(second.bars[0].segments.map((s) => [s.start, s.end]), [[0, 1], [2, 2]]);
  assert.equal(second.bars[0].segments[0].items[0].summary, "CCS");
  assert.equal(first.bars[0].entry.id, second.bars[0].entry.id);
});

test("Week and Month show the same aircraft rows across New Year's Day", () => {
  const start = "2026-12-30";
  const end = "2027-01-02";
  const trip = {
    ...journey, id: "new-year", start, end,
    legs: [{ ...journey.legs[0], date: start }, { ...journey.legs[1], date: end, reference: "Arrival" }],
  };
  const week = weekRows("2027-01-01", [trip]);
  const month = period(start, "Month");
  const sunday = month.indexOf("2026-12-27");
  const cells = month.slice(sunday, sunday + 7).map((day) => ({ day, items: itemsForDay(day, [trip], planes) }));
  assert.deepEqual(week, aircraftRows(cells, planes));
  assert.deepEqual(week[0].bars[0].segments.map((s) => [s.start, s.end, s.items[0].category]), [
    [3, 3, "Departure"], [4, 5, "Location"], [6, 6, "Arrival"],
  ]);
});

test("Day pins flights to their UTC reference time and keeps late labels inside the day", () => {
  assert.equal(dayPosition("00:00"), 0);
  assert.equal(dayPosition("12:00"), 50);
  assert.equal(dayPosition("15:30"), 15.5 / 24 * 100);
  const markers = flightMarkers(["00:00", "08:00", "08:15", "08:15", "19:30", "23:45"].map((time) => ({ time })));
  for (const marker of markers) {
    assert.equal(marker.pin, dayPosition(marker.item.time));
    assert.ok(marker.left >= 0 && marker.left + marker.width <= 100);
    for (const other of markers) {
      if (marker === other || marker.track !== other.track) continue;
      assert.ok(marker.left + marker.width <= other.left || other.left + other.width <= marker.left);
    }
  }
  assert.equal(markers[0].track, markers[1].track);
  assert.equal(markers[5].left + markers[5].width, markers[5].pin);
});

test("Daily totals follow the selected fleet and keep inactive aircraft visible", () => {
  const fleet = [...planes, { id: "second", registration: "N100EX" }, { id: "idle" }];
  const entries = [
    { ...journey, id: "trip", legs: [journey.legs[0], { ...journey.legs[1], reference: "Arrival" }] },
    { ...journey, id: "work", plane: "second", kind: "Maintenance", title: "Inspection" },
  ];
  const schedule = (day, selected = fleet) => dailySchedule(selected, itemsForDay(day, entries, fleet));
  const start = schedule(journey.start);
  assert.deepEqual(start.counts, { Departure: 1, Arrival: 0, Maintenance: 1, Location: 0 });
  assert.equal(start.rows.length, 3);
  assert.equal(start.rows[0].markers[0].item.summary, "BRM–CCS");
  assert.equal(start.rows[1].allDay[0].summary, "Inspection");
  assert.deepEqual(start.rows[2], { plane: fleet[2], markers: [], allDay: [] });
  const stay = schedule("2026-04-15", planes);
  assert.deepEqual(stay.counts, { Departure: 0, Arrival: 0, Maintenance: 0, Location: 1 });
  assert.equal(stay.rows[0].allDay[0].summary, "CCS");
  assert.equal(stay.rows[0].markers.length, 0);
  assert.equal(schedule(journey.end).counts.Arrival, 1);
  assert.deepEqual(schedule(journey.start, []).rows, []);
});

test("A midnight departure remains a timed event during overlapping maintenance", () => {
  const flight = { ...journey, id: "trip", legs: [{ ...journey.legs[0], time: "00:00" }] };
  const work = { ...journey, id: "work", kind: "Maintenance", title: "Inspection" };
  const items = itemsForDay(journey.start, [flight, work], planes);
  const [row] = dailySchedule(planes, items).rows;
  assert.equal(row.markers[0].pin, 0);
  assert.deepEqual(row.allDay.map((item) => item.category), ["Maintenance"]);
});

test("The event editor warns before losing routing, passengers or additional legs", () => {
  const out = { ...newLeg("2026-12-27"), from: { id: 1, iata_code: "JFK" }, to: { id: 2, ident: "MIA" } };
  const back = {
    ...newLeg("2026-12-29"),
    from: out.to,
    to: out.from,
    time: "17:00",
    passengers: [{ email: "test@example.com" }],
  };
  const flight = { trip: "Round trip", crew: ["pilot"], legs: [out, back] };
  assert.equal(itinerarySummary(flight.legs), "JFK → MIA → JFK");
  const multi = changeTrip(flight, "Multi-leg");
  assert.equal(tripWouldLoseData(flight, multi), false);
  assert.deepEqual(multi.legs, flight.legs);
  assert.equal(tripWouldLoseData(multi, changeTrip(multi, "One way")), true);
  const separate = { ...multi, legs: [out, { ...back, from: { id: 3, ident: "TEB" } }] };
  assert.equal(itinerarySummary(separate.legs), "JFK → MIA · TEB → JFK");
  assert.equal(tripWouldLoseData(separate, changeTrip(separate, "Round trip")), true);
  const longer = { ...multi, legs: [out, back, newLeg("2026-12-30")] };
  assert.equal(tripWouldLoseData(longer, changeTrip(longer, "Round trip")), true);
  const blank = { ...flight, legs: [newLeg(out.date), newLeg(back.date)] };
  assert.equal(tripWouldLoseData(blank, changeTrip(blank, "One way")), false);
});

test("Return passenger copy preserves documents and skips duplicates and incomplete records", () => {
  const person = { email: "a@example.com", documents: [{ type: "ID", number: "QA", files: [] }] };
  const incomplete = { email: "b@example.com", documents: [{ type: "ID", number: "" }] };
  assert.deepEqual(passengersToCopy([person, person, incomplete, { email: "bad" }], []), [person]);
  assert.deepEqual(passengersToCopy([person], [{ email: "A@example.com" }]), []);
  assert.match(passengerIssue(incomplete), /document/);
  assert.equal(remainingBytes({ data: "a".repeat(880000) }) < 0, true);
});

test("UTC layovers, quarter hours and maintenance dates handle day and year boundaries", () => {
  assert.equal(fullDaysBetween("2026-12-31", "2027-01-02"), 1);
  assert.equal(fullDaysBetween("2026-12-31", "2027-01-01"), 0);
  assert.equal(fullDaysBetween("", "2027-01-01"), 0);
  assert.equal(maintenanceEnd({ start: "2026-12-31", days: "2" }), "2027-01-02");
  assert.equal(maintenanceEnd({ start: "2026-12-31", days: "1.5" }), "");
  assert.equal(maintenanceEnd({ start: "9999-12-31", days: "1" }), "");
  assert.ok(timingIssue({ ...newLeg("2026-12-27"), time: "13:05" }));
  assert.equal(timingIssue({ ...newLeg("2026-12-27"), time: "13:15" }), null);
});

test("Conflict details exclude unrelated aircraft, flights without maintenance and the edited event", () => {
  const work = { ...journey, id: "work", kind: "Maintenance", title: "Annual inspection" };
  const entries = [work, { ...work, id: "other", plane: "other" }, { ...journey, id: "trip" }];
  const conflicts = (kind, id) => conflictingEvents(entries, "jet", id, kind, journey.end, "2026-04-20");
  assert.deepEqual(
    conflicts("Flight").map((c) => c.title),
    ["Annual inspection"],
  );
  assert.deepEqual(
    conflicts("Maintenance", "work").map((c) => c.title),
    ["BRM–CCS, CCS–BRM"],
  );
  assert.deepEqual(conflictingEvents(entries, "jet", undefined, "Maintenance", "2026-04-17", "2026-04-20"), []);
});

test("Details preserve the exact leg for identical times, stays and returns", () => {
  const legs = [
    { ...journey.legs[0], reference: "Departure" },
    { ...journey.legs[0], from: "CCS", to: "MIA", reference: "Departure" },
    { ...journey.legs[1], from: "MIA", reference: "Arrival" },
  ];
  const read = day => itemsForDay(day, [{ ...journey, legs }], planes).map(i => [i.category, i.legIndex]);
  assert.deepEqual(read(journey.start), [["Departure", 0], ["Departure", 1]]);
  assert.deepEqual(read("2026-04-15"), [["Location", 1]]);
  assert.deepEqual(read(journey.end), [["Arrival", 2]]);
  assert.deepEqual(itineraryRows(legs), [
    { index: 0, start: journey.start, end: journey.start, stayDays: 0 },
    { index: 1, start: journey.start, end: journey.start, stayDays: 0 },
    { index: 1, start: "2026-04-14", end: "2026-04-15", stayDays: 2 },
    { index: 2, start: journey.end, end: journey.end, stayDays: 0 },
  ]);
});

test("Itinerary shows only full intervening UTC days across year boundaries", () => {
  const rows = itineraryRows([{ date: "2026-12-31" }, { date: "2027-01-02" }, { date: "2027-01-03" }]);
  assert.deepEqual(rows.filter(row => row.stayDays), [
    { index: 0, start: "2027-01-01", end: "2027-01-01", stayDays: 1 },
  ]);
});

test("Maintenance counts both dates and distinguishes future and past schedules", () => {
  const progress = day => maintenanceProgress("2026-03-07", "2026-03-09", "2026-03-" + day);
  assert.deepEqual(progress("06"), { day: 0, days: 3, label: "Upcoming" });
  assert.deepEqual(progress("08"), { day: 2, days: 3, label: "Day 2 of 3" });
  assert.deepEqual(progress("09"), { day: 3, days: 3, label: "Day 3 of 3" });
  assert.deepEqual(progress("10"), { day: 3, days: 3, label: "Past" });
});
