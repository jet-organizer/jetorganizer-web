import assert from "node:assert/strict";
import { test } from "node:test";
import { newRepairAccess, repairDigests, trustedRepairOrigin } from "../features/logbooks/repair-access.ts";
import { repairBody } from "../features/logbooks/repair.ts";
import { discrepancyRow } from "../features/logbooks/maintenance.ts";

const report = { registration: "QA-82", folio: "MNT-00082", date: "2026-12-29", station: "KOPF",
  detail: "Cabin lamp", ata: "33-20", reporter: "Private reporter", credentials: "private credential" };

test("Each repair email has independent credentials and a fragment-only link", () => {
  const first = newRepairAccess("https://app.example.invalid", false);
  const second = newRepairAccess("https://app.example.invalid", false);
  const url = new URL(first.link);
  assert.equal(url.pathname, "/repair");
  assert.equal(url.search, "");
  assert.match(url.hash, /^#[a-f0-9]{64}$/);
  assert.match(first.code, /^\d{8}$/);
  assert.notEqual(second.link, first.link);
  assert.deepEqual(repairDigests(url.hash.slice(1), first.code), first.digests);
  assert.notEqual(repairDigests(url.hash.slice(1), "wrong").proof_digest, first.digests.proof_digest);
  assert.match(newRepairAccess("http://localhost:3000", true).link, /#local\./);
});

test("Repair uses a configured HTTPS origin and only the selected discrepancy in the email", () => {
  assert.equal(trustedRepairOrigin("https://app.example.invalid/ignored?a=2"), "https://app.example.invalid");
  for (const value of ["http://example.invalid", "not an origin", "https://user@example.invalid", undefined]) {
    assert.equal(trustedRepairOrigin(value), undefined);
  }
  const message = repairBody(report, "Test Shop", "[Secure link]", "[Generated on send]");
  for (const text of ["Test Shop", "MNT-00082", "QA-82", "Cabin lamp", "12/29/2026", "[Secure link]", "72 hours"]) {
    assert.ok(message.includes(text));
  }
  assert.doesNotMatch(message, /Private reporter|private credential/);
});

test("Open, Open MWI and outstanding DMI can request repair independently of delivery history", () => {
  const row = (status, mwi, dmi, sent) => discrepancyRow({ ...report, snapshot: report, ata: {}, status, mwi, dmi }, undefined, sent);
  assert.equal(row("Open", false, false).canRepair, true);
  assert.equal(row("Open", true, false).canRepair, true);
  assert.equal(row("Closed", false, true).canRepair, true);
  assert.equal(row("Closed", false, false, true).canRepair, false);
  assert.equal(row("Voided", false, true).canRepair, false);
  assert.equal(row("Open", false, false, false).hasRepairs, true);
  assert.equal(row("Open", false, false, false).repairSent, false);
  assert.equal(row("Open", false, false, true).repairSent, true);
});
