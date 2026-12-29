import assert from "node:assert/strict";
import test from "node:test";
import { deferralDeadline, readDeferral } from "../features/logbooks/deferral.ts";
import { discrepancyRow, discrepancyTotals, matchesStatus } from "../features/logbooks/maintenance.ts";

test("Local deadlines count UTC calendar days from the discrepancy, including leap days", () => {
  for (const [group, days, due] of [
    ["A", 5, "2027-01-02"], ["B", 3, "2026-12-31"], ["C", 10, "2027-01-07"], ["D", 120, "2027-04-27"],
  ]) assert.deepEqual(deferralDeadline("2026-12-28", group, "5"), { days, due });
  assert.equal(deferralDeadline("2028-02-28", "A", "1").due, "2028-02-29");
  for (const value of ["", "-1", "1.5", "0", "1e3", "9999999"]) {
    assert.equal(deferralDeadline("2026-12-28", "A", value), null);
  }
  assert.equal(deferralDeadline("2026-02-29", "B", ""), null);
  assert.equal(deferralDeadline("2026-12-28", "X", ""), null);
});

test("Pilot capability and expiry stay confined to local test sessions", () => {
  const base = { snapshot: {}, ata: {}, pilot: true, revision: "one", status: "Open", mwi: true };
  const due = "2026-12-31";
  assert.equal(discrepancyRow(base).canDefer, false);
  assert.equal(discrepancyRow(base, due).canDefer, true);
  for (const change of [{ pilot: false }, { revision: null }, { correction: "Pending review" },
    { inspection: "Awaiting inspection" }, { inspection: "Returned" }, { status: "Closed" }, { status: "Voided" }]) {
    assert.equal(discrepancyRow({ ...base, ...change }, due).canDefer, false);
  }
  const closed = { ...base, due, status: "Closed", dmi: true };
  assert.equal(discrepancyRow(closed).expired, false);
  assert.equal(discrepancyRow(closed, due).expired, false);
  const row = discrepancyRow(closed, "2027-01-01");
  for (const label of ["MWI", "Closed", "DMI", "Closed/DMI", "Expired"]) assert.ok(matchesStatus(row, label));
  assert.deepEqual(discrepancyTotals([row]), { Open: 0, Closed: 1, MWI: 1, DMI: 1 });
  assert.equal(discrepancyRow({ ...closed, dmi: false }, "2027-01-01").expired, false);
  assert.equal(discrepancyRow({ ...closed, status: "Voided" }, "2027-01-01").expired, false);
});

test("A single signature and one complete guidance source are required", () => {
  const form = new FormData();
  const check = () => readDeferral(form, "2026-12-28", "2026-12-31");
  const valid = { category: "B", due: "2026-12-31", mel: " QA ", transfer: "9", detail: "Reason",
    guidance: "internal", advisorLicense: "id", advisorRevision: "v1", license: "pilot", licenseRevision: "v2", singleSignature: "yes" };
  for (const [key, value] of Object.entries(valid)) form.set(key, value);
  assert.equal(check().values.mel, "QA");
  for (const [key, value] of Object.entries(valid)) {
    form.set(key, " ");
    assert.ok(check().error, key);
    form.set(key, value);
  }
  form.set("guidance", "external");
  assert.ok(check().error);
  form.set("firstName", "External"); form.set("lastName", "Advisor"); form.set("externalLicense", "QA");
  assert.equal(check().values.advisorLicense, undefined);
  assert.ok(readDeferral(form, "2026-12-28", "2027-01-01").error);
  form.set("due", "2027-01-03");
  assert.ok(check().error);
});
