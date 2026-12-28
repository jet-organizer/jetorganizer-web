import assert from "node:assert/strict";
import test from "node:test";
import { validateCorrection } from "../features/logbooks/corrections.ts";
import { discrepancyRow, discrepancyTotals, matchesStatus } from "../features/logbooks/maintenance.ts";

const strokes = [{ x: 1, y: 1, start: true }, { x: 45, y: 15 }, { x: 40, y: 25 }];
const request = { kind: "request", revision: "base", latest: "10", detail: "Updated", reason: "Clarify", strokes };

test("A signed correction needs text, a reason and a fresh drawing", () => {
  assert.equal(validateCorrection(request), null);
  for (const detail of [" ", "x".repeat(12001), null]) assert.ok(validateCorrection({ ...request, detail }));
  for (const reason of [" ", "x".repeat(2001), null]) {
    assert.ok(validateCorrection({ ...request, reason }));
    assert.ok(validateCorrection({ kind: "reject", reason }));
  }
  assert.equal(validateCorrection({ kind: "reject", reason: "Incorrect reference" }), null);
  assert.equal(validateCorrection({ kind: "approve" }), null);
});

test("Primary and inspector pads reject blank, tiny, disconnected and malformed marks", () => {
  for (const points of [[], [strokes[0]], Array(4).fill(strokes[0]), Array(2001).fill(strokes[1]),
    [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }],
    strokes.map(p => ({ ...p, start: true })), [...strokes, { x: 601, y: 2 }],
    [...strokes, { x: 7, y: NaN }], [...strokes, { x: 3.1, y: 2 }], null]) {
    assert.ok(validateCorrection({ ...request, strokes: points }));
    assert.ok(validateCorrection({ kind: "inspect", strokes: points }));
  }
  assert.equal(validateCorrection({ kind: "inspect", strokes }), null);
});

test("Review filters do not replace current status, indicators or due dates", () => {
  const report = { snapshot: {}, ata: {}, signed: true, status: "Closed", dmi: true, due: "2026-12-31" };
  for (const correction of ["Awaiting inspector", "Pending review"]) {
    const row = discrepancyRow({ ...report, correction });
    assert.equal(matchesStatus(row, correction), true);
    assert.equal(matchesStatus(row, "Closed/DMI"), true);
    assert.equal(row.due, report.due);
    assert.deepEqual(discrepancyTotals([row]), { Open: 0, Closed: 1, MWI: 0, DMI: 1 });
  }
  assert.equal(discrepancyRow({ ...report, status: "Open", revision: "id", canEdit: true }).canEdit, false);
});
