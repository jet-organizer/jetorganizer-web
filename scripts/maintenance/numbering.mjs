import { text } from "./bubble.mjs";

// Bubble stores the last number used. Web reserves the next available number.
const maxSerial = 2_147_483_647;
const serial = n => Number.isInteger(n) && n > 0 && n <= maxSerial;
const format = (prefix, number) => prefix + "-" + String(number).padStart(5, "0");
function parse(folio) {
  if (!text(folio)) return null;
  const match = /^([A-Za-z0-9][A-Za-z0-9_-]*)-(\d+)$/.exec(folio);
  if (!match || !serial(Number(match[2]))) return null;
  return { prefix: match[1], number: Number(match[2]), key: format(match[1], Number(match[2])) };
}

export function numbering(plane, target, rows, flag) {
  const prefix = plane.log_maintenance_prefixNumber;
  const last = plane.log_maintenance_currentNumber;
  const next = target?.maintenance_logbook_starting_number;
  const validSource = text(prefix) && parse(format(prefix, 1)) && (last === 0 || serial(last));
  const validTarget = target?.maintenance_logbook_prefix === prefix && serial(next);
  if (!validSource) flag("BAD_SOURCE_COUNTER", "aircraft[0]");
  if (target && !validTarget) flag("BAD_TARGET_SERIES", "context.target");
  const existing = new Set();
  const issued = new Set();
  const serials = new Set();
  let reliable = validSource && validTarget;
  let highestSource = 0, highestTarget = 0;
  for (const [i, value] of (target?.folios ?? []).entries()) {
    const folio = parse(value);
    if (!folio || value !== folio.key || existing.has(folio.key)) {
      flag("INVALID_TARGET_FOLIO", `context.target.folios[${i}]`);
      reliable = false;
    }
    if (!folio) continue;
    existing.add(folio.key);
    if (folio.prefix === prefix) highestTarget = Math.max(highestTarget, folio.number);
  }
  for (const [i, row] of rows.entries()) {
    const path = `maintenance[${i}]`;
    const folio = parse(row.logbook_formatted);
    if (!folio || row.logbook_formatted !== folio.key || row.logbook_number !== folio.number) {
      flag("INCONSISTENT_FOLIO", path);
      reliable = false;
    }
    if (!folio) continue;
    if (issued.has(folio.key)) flag("DUPLICATE_FOLIO", path);
    if (existing.has(folio.key)) flag("TARGET_COLLISION", path);
    issued.add(folio.key);
    if (folio.prefix === prefix) {
      serials.add(folio.number);
      highestSource = Math.max(highestSource, folio.number);
    } else flag("OTHER_PREFIX", path);
  }
  let previous;
  for (const n of [...serials].sort((a, b) => a - b)) {
    if (previous !== undefined && n > previous + 1) flag("SOURCE_GAP", "maintenance", { from: previous + 1, to: n - 1 });
    previous = n;
  }
  if (last !== highestSource) flag("SOURCE_COUNTER_MISMATCH", "aircraft[0].log_maintenance_currentNumber");
  if (next <= highestTarget) flag("STALE_TARGET_COUNTER", "context.target.maintenance_logbook_starting_number");
  const candidate = reliable ? Math.max(last + 1, highestSource + 1, highestTarget + 1, next) : null;
  // Issuance must also be able to store candidate + 1 in the PostgreSQL integer counter.
  if (candidate >= maxSerial) flag("COUNTER_EXHAUSTED", "context.target");
  const flight = plane.log_currentNumber;
  const flightPrefix = plane.log_prefixNumber;
  const flightFolio = (flight === 0 || serial(flight)) && text(flightPrefix) && parse(format(flightPrefix, 1))
    ? format(flightPrefix, flight) : null;
  if (!flightFolio) flag("BAD_FLIGHT_COUNTER", "aircraft[0]");
  return {
    lastBubble: validSource ? last : null, highestSource, highestTarget: target ? highestTarget : null,
    webNext: validTarget ? next : null,
    candidate: candidate && candidate < maxSerial ? format(prefix, candidate) : null,
    flightReference: flightFolio,
  };
}
