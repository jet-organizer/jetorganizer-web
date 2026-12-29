import assert from "node:assert/strict";
import test from "node:test";
import { discrepancyRow, discrepancyTotals } from "../features/logbooks/maintenance.ts";
import { readRelease } from "../features/logbooks/release.ts";

const today = "2026-12-29";
const context = { work: "closure", versions: ["report", "closure"], workDate: "2026-12-25",
  licenses: [{ id: "credential", revision: "rev", issued: "2026-12-26" }] };
function parse(fields = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ inspectionType: " Visual ", station: " KOPF ",
    date: today, license: "credential", licenseRevision: "rev", ...fields })) form.set(key, value);
  return readRelease(form, context, today);
}

test("Release binds the reviewed work and license, ignoring client identity and aircraft fields", () => {
  assert.deepEqual(parse({ work: "other", signer: "fake", time: "test", readings: "0" }).values, {
    expected_versions: context.versions, work_id: "closure", inspection_type: "Visual", station: "KOPF",
    released_on: today, license_id: "credential", license_revision: "rev",
  });
  for (const fields of [{ inspectionType: " " }, { station: "" }, { station: "x".repeat(121) },
    { inspectionType: "x".repeat(121) }, { date: "2026-12-24" }, { date: "2026-12-25" },
    { date: "2026-12-30" }, { date: "2026-11-31" }, { licenseRevision: "old" }, { license: "other" }]) {
    assert.ok(parse(fields).error);
  }
  assert.ok(parse({ date: "2026-12-26" }).values);
});

test("Only eligible local closures can open release and signing preserves the existing counters", () => {
  const report = { status: "Closed", signed: true, releaseAuthorized: true, releaseWork: "closure",
    revision: "report", mwi: false, dmi: false, snapshot: {}, ata: {} };
  const row = fields => discrepancyRow({ ...report, ...fields }, today);
  assert.equal(row({}).releaseWork, "closure");
  assert.equal(discrepancyRow(report).releaseWork, null);
  for (const fields of [{ status: "Open" }, { status: "Voided" }, { signed: false }, { released: true },
    { dmi: true }, { mwi: true }, { releaseAuthorized: false }, { inspection: "Awaiting inspection" },
    { inspection: "Returned" }, { correction: "Pending review" }, { revision: null }, { releaseWork: null }]) {
    assert.equal(row(fields).releaseWork, null);
  }
  const released = row({ released: true });
  assert.equal(released.released, true);
  assert.deepEqual(discrepancyTotals([row({})]), discrepancyTotals([released]));
});
