import assert from "node:assert/strict";
import test from "node:test";
import { discrepancyRow, discrepancyTotals, matchesStatus } from "../features/logbooks/maintenance.ts";

const report = {
  id: "one", date: "2026-12-28", folio: "MNT-00081", station: "KOPF", reporter: "QA",
  detail: "Cabin light", status: "Open", mwi: true, dmi: false, due: null,
  snapshot: { registration: "TEST-01", type: "AT45", serial: null, owner: "Test", fuel: 1000 },
  ata: { chapter: "33", section: "20" }, pilot: true, manager: false,
};

test("A watch counts once in Open and MWI, while a deferred item stays visible under Closed and DMI", () => {
  const rows = [discrepancyRow(report), discrepancyRow({
    ...report, id: "two", status: "Closed", mwi: false, dmi: true, due: "2026-12-01",
  })];
  const before = discrepancyTotals(rows);
  assert.deepEqual(before, { Open: 1, Closed: 1, MWI: 1, DMI: 1 });
  for (const label of ["Open", "MWI"]) assert.deepEqual(rows.filter(row => matchesStatus(row, label)), [rows[0]]);
  for (const label of ["Closed", "DMI", "Closed/DMI"]) assert.deepEqual(rows.filter(row => matchesStatus(row, label)), [rows[1]]);
  assert.equal(rows[1].due, "2026-12-01");
  assert.deepEqual(discrepancyTotals(rows), before);
});

test("Voids have no active indicators and a separate watch may coexist with a deferral", () => {
  const deferred = discrepancyRow({ ...report, status: "Closed", dmi: true, due: "2026-12-31" });
  const voided = discrepancyRow({ ...report, status: "Voided", dmi: true, due: "2026-12-31" });
  assert.deepEqual(discrepancyTotals([deferred, voided]), { Open: 0, Closed: 1, MWI: 1, DMI: 1 });
  assert.equal(matchesStatus(voided, "Voided"), true);
  assert.equal(voided.due, "");
  assert.equal(discrepancyRow({ ...report, due: "2026-12-31" }).due, "");
});

test("Search metadata uses the report snapshot and excludes operational readings and permissions", () => {
  const row = discrepancyRow(report);
  assert.equal(row.registration, "TEST-01");
  assert.equal(row.ata, "33-20");
  assert.match(row.searchText, /KOPF ATA 33-20 AT45 MWI/);
  for (const key of ["snapshot", "pilot", "manager", "fuel"]) assert.ok(!(key in row));
  assert.equal(discrepancyRow({ ...report, ata: {} }).ata, "");
});
