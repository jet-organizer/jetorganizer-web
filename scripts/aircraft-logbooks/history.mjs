// Input is reviewed Bubble development evidence, with clocks normalized to UTC.
// This path only supports contiguous, unattributed flights on the two-engine test aircraft.
import assert from "node:assert/strict";
import { fuelFigures, timing } from "../../features/logbooks/logbooks.ts";

function counters({ airframe, engine1, engine2, apu, fuel }) {
  for (const pair of [airframe, engine1, engine2, apu]) {
    assert.equal(pair.length, 2);
    assert.ok(pair.every(value => Number.isSafeInteger(value) && value >= 0), "Invalid opening counters");
  }
  assert.ok(Number.isFinite(fuel) && fuel >= 0);
  return {
    airframe: airframe[0], landings: airframe[1],
    engineTimes: [engine1[0], engine2[0]], engineCycles: [engine1[1], engine2[1]],
    apuTime: apu[0], apuCycles: apu[1], fuel,
  };
}

function date(value) {
  assert.match(value, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(value).toISOString().slice(0, 10), value);
  return value;
}

export function prepareHistory({ aircraft, flights, nextFlight, nextMaintenance }, mapping) {
  assert.equal(aircraft, mapping.aircraft[0], "Unmapped Bubble aircraft");
  assert.match(aircraft, /^\d+x\d+$/);
  assert.ok(Array.isArray(flights) && flights.length > 0);
  assert.ok([nextFlight, nextMaintenance].every(n => Number.isSafeInteger(n) && n > 0));
  const ids = new Set();
  let closing, previousArrival;
  const entries = flights.map((f, index) => {
    assert.equal(f.aircraft, aircraft);
    assert.equal(f.status, "Filled");
    assert.equal(f.pilot, null, "Only reviewed flights without pilot credit are supported");
    assert.ok(f.remark == null || (typeof f.remark === "string" && f.remark.length <= 1000));
    assert.match(f.id, /^\d+x\d+$/);
    assert.ok(!ids.has(f.id), "Duplicate source flight");
    ids.add(f.id);
    const serial = nextFlight - flights.length + index;
    assert.ok(serial > 0);
    assert.equal(f.number, "FLT-" + String(serial).padStart(5, "0"));
    for (const airport of [f.from, f.to]) assert.match(airport, /^[A-Z0-9]{4}$/);
    for (const clock of [f.out, f.off, f.on, f.in]) assert.match(clock, /^([01]\d|2[0-3]):[0-5]\d$/);
    const opening = counters(f.opening);
    if (closing) assert.deepEqual(opening, closing, "Non-contiguous aircraft readings");
    const details = {
      flown: date(f.date), out: f.out, off: f.off, on: f.on, in: f.in,
      distance: f.distance, landing_total: f.landings, remark: f.remark,
      fuel_before: opening.fuel, fuel_off: f.fuelOff, fuel_on: f.fuelOn,
      uplift_amount: f.gallons, uplift_unit: "GL", uplift_date: date(f.upliftDate),
    };
    const elapsed = timing(details);
    assert.ok(elapsed?.flight_minutes > 0 && elapsed.block_minutes >= elapsed.flight_minutes);
    assert.equal(elapsed.block_minutes, f.blockMinutes);
    assert.equal(elapsed.flight_minutes, f.flightMinutes);
    const departure = Date.parse(f.date + "T" + f.out + ":00Z");
    assert.ok(previousArrival == null || departure >= previousArrival, "Overlapping source flights");
    previousArrival = departure + elapsed.block_minutes * 60000;
    assert.ok(Number.isSafeInteger(f.landings) && f.landings > 0);
    assert.ok([true, false, null].includes(f.nightLanding));
    if (f.nightLanding !== null) {
      assert.equal(f.landings, 1, "A night flag cannot classify multiple landings");
      details.landing_day = f.nightLanding ? 0 : 1;
      details.landing_night = f.nightLanding ? 1 : 0;
    }
    for (const key of ["distance", "gallons", "fuelOff", "fuelOn"]) {
      assert.ok(Number.isFinite(f[key]) && f[key] >= 0);
    }
    assert.ok(f.fuelOff >= f.fuelOn);
    const fuel = fuelFigures(details, { unit: "LB", fuel_balance: opening.fuel });
    assert.equal(fuel.uplift, f.upliftLb);
    assert.equal(fuel.fuel_used, f.used);
    assert.equal(fuel.fuel_correction, f.correction);
    if (f.cause != null) {
      assert.equal(f.cause, "Maintenance Engine Run");
      assert.ok(Number.isFinite(f.engineRun) && f.engineRun >= 0);
      details.fuel_cause = f.cause;
      details.engine_run = f.engineRun;
    } else assert.ok(f.engineRun == null);
    if (f.apuMinutes != null || f.apuCycles != null) {
      assert.ok([f.apuMinutes, f.apuCycles].every(n => Number.isSafeInteger(n) && n >= 0));
      details.apu_minutes = f.apuMinutes;
      details.apu_cycles = f.apuCycles;
    }
    const seconds = elapsed.flight_minutes * 60;
    closing = {
      airframe: opening.airframe + seconds, landings: opening.landings + f.landings,
      engineTimes: opening.engineTimes.map(t => t + seconds),
      engineCycles: opening.engineCycles.map(c => c + 1),
      apuTime: opening.apuTime + (f.apuMinutes ?? 0) * 60,
      apuCycles: opening.apuCycles + (f.apuCycles ?? 0), fuel: f.fuelOn,
    };
    return { id: f.id, number: f.number, origin: f.from, destination: f.to,
      opening, details: { ...details, ...elapsed, ...fuel } };
  });
  return { account: mapping.account[1], owner: mapping.owner[1], plane: mapping.aircraft[1],
    entries, closing, nextFlight, nextMaintenance };
}
