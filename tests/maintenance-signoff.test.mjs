import assert from "node:assert/strict";
import test from "node:test";
import { readParts } from "../features/logbooks/parts.ts";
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

test("Inspection requests require an assigned inspector and exclude single-signature confirmation", () => {
  assert.ok(parse({ inspection: "yes", inspector: "person" }).error);
  assert.ok(parse({ inspection: "yes", singleSignature: "" }).error);
  const { values } = parse({ inspection: "yes", inspector: "person", singleSignature: "", technician: "other" });
  assert.equal(values.inspector_id, "person");
  assert.equal(values.single_signature, false);
  assert.ok(!("technician" in values));
});

test("Pending inspection locks the entry without clearing watch or closing the discrepancy", () => {
  const row = discrepancyRow({ status: "Open", snapshot: {}, ata: {}, mwi: true, revision: "v1",
    inspection: "Awaiting inspection", canEdit: true, canSignoff: true, canInspect: true });
  assert.equal(row.canEdit, false);
  assert.equal(row.canSignoff, false);
  assert.equal(row.canInspect, true);
  assert.equal(row.mwi, true);
  assert.equal(row.status, "Open");
});

test("Reassignment requires explicit permission and a pending inspection on an open report", () => {
  const report = { status: "Open", snapshot: {}, ata: {}, inspection: "Awaiting inspection", canReassign: true };
  assert.equal(discrepancyRow(report).canReassign, true);
  for (const fields of [{ canReassign: undefined, manager: true }, { canReassign: false, canInspect: true },
    { inspection: "Returned" }, { inspection: null }, { status: "Closed" }, { status: "Voided" },
    { correction: "Awaiting inspector" }, { correction: "Pending review" }]) {
    assert.equal(discrepancyRow({ ...report, ...fields }).canReassign, false);
  }
});

test("DMI resolution requires an explicit local target and a date on or after deferral", () => {
  const form = new FormData();
  const item = { id: "target", date: "2026-12-27", due: "2026-12-28" };
  for (const [name, value] of Object.entries({ operation: "resolve_dmi", date: "2026-12-29",
    license: "qa", licenseRevision: "current", singleSignature: "yes", detail: "Fixed" })) form.set(name, value);
  const parseDmi = () => readSignoff(form, "2026-12-29", item);
  assert.ok(readSignoff(form, "2026-12-29").error);
  assert.equal(parseDmi().values.operation, "resolve_dmi");
  form.set("date", "2026-12-26");
  assert.ok(parseDmi().error);
  form.set("date", "2026-12-27");
  form.set("singleSignature", "");
  form.set("inspection", "yes");
  form.set("inspector", "other");
  assert.equal(parseDmi().values.inspector_id, "other");
  for (const name of ["watch", "corrective", "resolve_watch", "release"]) {
    form.set("operation", name);
    assert.ok(parseDmi().error);
  }
});

test("Only the matching local DMI capability opens a closed folio for resolution or inspection", () => {
  const base = { status: "Closed", dmi: true, due: "2026-12-27", canResolveDmi: true, canSignoff: true,
    mwi: true, snapshot: {}, ata: {}, revision: "report" };
  const local = fields => discrepancyRow({ ...base, ...fields }, "2026-12-29");
  assert.equal(discrepancyRow(base).canResolveDmi, false);
  assert.equal(local({}).expired, true);
  assert.equal(local({}).canSignoff, false);
  assert.equal(local({}).canResolveDmi, true);
  assert.equal(local({ inspection: "Returned" }).canResolveDmi, true);
  for (const fields of [{ dmi: false }, { status: "Open" }, { status: "Voided" }, { canResolveDmi: false },
    { inspection: "Awaiting inspection" }, { revision: null }, { correction: "Pending review" }]) {
    assert.equal(local(fields).canResolveDmi, false);
  }
  const pending = { inspection: "Awaiting inspection", canInspect: true, canReassign: true };
  for (const key of ["canInspect", "canReassign"]) {
    assert.equal(local(pending)[key], true);
    assert.equal(discrepancyRow({ ...base, ...pending })[key], false);
    assert.equal(local({ ...pending, dmi: false })[key], false);
  }
  const resolved = local({ dmi: false });
  assert.equal(resolved.expired, false);
  assert.equal(resolved.due, "");
  assert.equal(resolved.mwi, true);
  assert.equal(resolved.status, "Closed");
});

test("Parts preserve leading zeros, order and the optional free-text tool on corrective work only", () => {
  const form = new FormData();
  const row = { partOff: " A ", serialOff: "001", partOn: "B", serialOn: "002", tool: "", partDue: "2028-02-29" };
  assert.deepEqual(readParts(form, "watch"), { parts: [] });
  for (const item of [row, { ...row, partOff: "C", tool: "Fixture 27" }]) {
    for (const [key, value] of Object.entries(item)) form.append(key, value);
  }
  for (const action of ["corrective", "resolve_watch", "resolve_dmi"]) {
    const { parts } = readParts(form, action);
    assert.deepEqual(parts[0], { partOff: "A", serialOff: "001", partOn: "B", serialOn: "002", tool: "", due: "2028-02-29" });
    assert.equal(parts[1].tool, "Fixture 27");
  }
  for (const action of ["watch", "release", "defer"]) assert.ok(readParts(form, action).error);
  form.delete("serialOn");
  assert.ok(readParts(form, "corrective").error);
});

test("Invalid, missing and misaligned part values cannot be signed", () => {
  for (const override of [{ partOff: " " }, { serialOn: "" }, { tool: "x".repeat(121) },
    { partDue: "2026-02-29" }, { partDue: "0000-01-01" }, { partDue: "" }, { serialOff: "a\nb" }]) {
    const form = new FormData();
    for (const [name, value] of Object.entries({ partOff: "A", serialOff: "1", partOn: "B", serialOn: "2",
      tool: "No", partDue: "2027-01-01", ...override })) form.set(name, value);
    assert.ok(readParts(form, "corrective").error);
  }
});
