import assert from "node:assert/strict";
import test from "node:test";
import { prepareHistory } from "../scripts/aircraft-logbooks/history.mjs";
import { landings, validateClose } from "../features/logbooks/logbooks.ts";

const mapping = { aircraft: ["123x123", "plane"], account: ["a", "tenant"], owner: ["b", "owner"] };
function sample() {
  const first = {
    aircraft: "123x123", id: "124x124", pilot: null, status: "Filled", number: "FLT-00010",
    from: "KMIA", to: "KFLL", date: "2026-12-28", out: "00:00", off: "00:08", on: "00:28", in: "00:34",
    distance: 32, blockMinutes: 34, flightMinutes: 20, landings: 1, nightLanding: true,
    opening: { airframe: [360000, 70], engine1: [324000, 60], engine2: [288000, 50], apu: [108000, 40], fuel: 3000 },
    apuMinutes: 17, apuCycles: 1, upliftDate: "2026-12-27", gallons: 100, upliftLb: 670,
    fuelOff: 3670, fuelOn: 3010, used: 660, correction: 0,
  };
  const second = {
    ...first, id: "125x125", number: "FLT-00011", from: "KFLL", to: "KOPF", distance: 24,
    out: "23:42", off: "23:44", on: "23:56", in: "23:58", blockMinutes: 16, flightMinutes: 12,
    opening: { airframe: [361200, 71], engine1: [325200, 61], engine2: [289200, 51], apu: [109020, 41], fuel: 3010 },
    apuMinutes: null, apuCycles: null, nightLanding: null, fuelOff: 3450, fuelOn: 3000,
    used: 450, correction: 230, cause: "Maintenance Engine Run", engineRun: 180,
  };
  return { aircraft: first.aircraft, nextFlight: 12, nextMaintenance: 84, flights: [first, second] };
}

test("historical inputs reconcile in seconds without assigning unknown takeoffs or landing splits", () => {
  const { entries: [first, second], closing } = prepareHistory(sample(), mapping);
  assert.equal(first.details.landing_night, 1);
  assert.equal(first.details.takeoff_night, undefined);
  assert.equal(second.details.landing_day, undefined);
  assert.equal(second.details.landing_night, undefined);
  assert.equal(second.details.apu_minutes, undefined);
  assert.equal(landings(second.details), 1);
  assert.equal(landings({landing_day: 2, landing_night: 1}), 3);
  assert.match(validateClose(second.details, second.details.flown), /pilot/);
  assert.deepEqual(closing, { airframe: 361920, landings: 72, engineTimes: [325920, 289920],
    engineCycles: [62, 52], apuTime: 109020, apuCycles: 41, fuel: 3000 });
});

test("reject a mismatched identity, folio, clock, counter, fuel or pilot before writing", () => {
  for (const patch of [{ aircraft: "1x2" }, { id: "124x124" }, { number: "FLT-00012" }, { pilot: "unknown" },
    { status: "Incomplete" }, { date: "2026-02-30" }, { off: "23:45" }, { blockMinutes: 10 },
    { opening: sample().flights[0].opening }, { correction: 231 }, { upliftLb: 100 }, { used: 449 }]) {
    const source = sample();
    Object.assign(source.flights[1], patch);
    assert.throws(() => prepareHistory(source, mapping));
  }
});
