import assert from "node:assert/strict";
import test from "node:test";
import { discrepancyRow } from "../features/logbooks/maintenance.ts";
import { readSignoff, signoffChoices } from "../features/logbooks/signoff.ts";
import { validateSignature } from "../features/logbooks/corrections.ts";

function parse(overrides = {}) {
  const form = new FormData();
  const fields = {
    operation: "watch", date: "2026-12-28", detail: " Monitor ", license: "document",
    licenseRevision: "current", singleSignature: "yes", ...overrides,
  };
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return readSignoff(form, "2026-12-28");
}

test("Signoff only accepts supported transitions and excludes client identity, release and counters", () => {
  for (const operation of ["watch", "resolve_watch", "corrective"]) {
    assert.deepEqual(parse({ operation, signer: "other", release: "true", counter: "123", pilot: "true" }).values, {
      operation, executed_on: "2026-12-28", description: "Monitor", license_id: "document",
      license_revision: "current", single_signature: true,
    });
  }
  for (const operation of ["release", "void", "defer", "resolve_dmi", "__proto__", "constructor", ""]) {
    assert.ok(parse({ operation }).error);
  }
});

test("Signoff requires an execution date, narrative, current credential and single-signature confirmation", () => {
  for (const fields of [{ date: "2026-12-29" }, { date: "2026-02-29" }, { detail: " " },
    { detail: "x".repeat(12001) }, { license: "" }, { licenseRevision: "" }, { singleSignature: "no" }]) {
    assert.ok(parse(fields).error);
  }
  assert.ok(validateSignature([]));
  assert.equal(validateSignature([{ x: 5, y: 5, start: true }, { x: 30, y: 50 }, { x: 60, y: 30 }]), null);
});

test("Only issued, matching licenses are selectable for the action and execution day", () => {
  const choice = { id: "one", revision: "v1", operation: "watch", issued: "2026-12-28", expires: null };
  const options = { choices: [choice, { ...choice, id: null }, { ...choice, operation: "corrective" },
    { ...choice, issued: "2026-12-29" }, { ...choice, expires: "2026-12-27" }] };
  assert.deepEqual(signoffChoices(options, "watch", "2026-12-28"), [choice]);
  assert.deepEqual(signoffChoices(options, "resolve_watch", "2026-12-28"), []);
});

test("An assigned technician can resolve an open signed watch but cannot edit its original report", () => {
  const row = { status: "Open", snapshot: {}, ata: {}, mwi: true, signed: true, canEdit: true,
    revision: "original", canSignoff: true };
  assert.equal(discrepancyRow(row).canSignoff, true);
  assert.equal(discrepancyRow(row).canEdit, false);
  for (const override of [{ status: "Closed" }, { status: "Voided" }, { canSignoff: false }, { revision: null }]) {
    assert.equal(discrepancyRow({ ...row, ...override }).canSignoff, false);
  }
});
