import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { attachmentUrl, sampleDocuments, samplePilot, sampleTraining } from "../features/crew/models/sample.ts";
import { sampleUsers } from "../features/users/models/user.ts";
import { dashboardLinks, visibleLinks } from "../features/dashboard/navigation.ts";
import {
  browseDocuments, expirationState, fileType, matchesAttachment, maxFileBytes, readRecord, titleOf, validateUploads,
} from "../features/crew/models/record.ts";

const details = {
  license: { licenseType: "ATP", number: "TEST", authority: "FAA" },
  medical: { medicalClass: "2nd", authority: "FAA" },
  training: { title: "Recurrent", company: "Test school", aircraft: "C172", grounding: "No" },
  passport: { number: "TEST", birth: "1990-01-01", nationality: "Example" },
};

function parse(kind, changes = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    kind, issued: "2024-02-29", expires: "2026-01-31", ...details[kind], ...changes,
  })) form.set(key, value);
  return readRecord(form);
}

test("documents follow directory access across owner menus", () => {
  for (const menu of ["owners", "users", "hidden"]) {
    for (const allowed of [true, false]) {
      const links = visibleLinks(dashboardLinks, menu, allowed);
      assert.equal(links.some(link => link.href === "/app/documents"), allowed);
    }
  }
});

test("each document saves only its own fields and preserves the entered aircraft", () => {
  for (const kind of Object.keys(details)) {
    const { data } = parse(kind, { ignored: "extra" });
    assert.deepEqual(data.details, details[kind]);
    assert.ok(titleOf(data));
  }
  assert.equal(parse("license", { permanent: "on", expires: "" }).data.expires, null);
  assert.ok(parse("medical", { permanent: "on", expires: "" }).error);
});

test("invalid categories, dates, missing fields and unsupported choices fail validation", () => {
  for (const [kind, changes] of [
    ["toString", {}], ["license", { issued: "2025-02-29" }], ["license", { licenseType: "Other" }],
    ["medical", { medicalClass: "4th" }], ["medical", { expires: "2024-02-28" }],
    ["passport", { birth: "2025-01-01" }], ["passport", { number: "  " }],
    ["training", { grounding: "Maybe" }], ["training", { company: "x".repeat(161) }],
  ]) assert.ok(parse(kind, changes).error);
});

test("warning includes the notice date and expiration day", () => {
  const record = { notice: "2026-12-02", expires: "2027-01-01" };
  assert.equal(expirationState(record, "2026-12-01"), "Current");
  assert.equal(expirationState(record, "2026-12-02"), "Due soon");
  assert.equal(expirationState(record, "2027-01-01"), "Due soon");
  assert.equal(expirationState(record, "2027-01-02"), "Expired");
  assert.equal(expirationState({ notice: null, expires: null }, "2027-01-02"), "No expiration");
});

test("check signatures separately from upload metadata and enforce size boundaries", () => {
  assert.equal(fileType(Buffer.from("ffd8ff", "hex")), "image/jpeg");
  assert.equal(fileType(Buffer.from("89504e470d0a1a0a", "hex")), "image/png");
  assert.equal(fileType(Buffer.from("%PDF-1.4")), "application/pdf");
  assert.equal(fileType(Buffer.from("%PDF")), null);
  assert.equal(fileType(Buffer.from("<html>")), null);
  const file = { name: "test.pdf", size: maxFileBytes, type: "application/pdf" };
  assert.equal(validateUploads(Array(6).fill(file)), null);
  assert.ok(validateUploads(Array(7).fill(file)));
  for (const changes of [{ size: 0 }, { size: maxFileBytes + 1 }, { type: "text/html" }, { name: " " }]) {
    assert.ok(validateUploads([{ ...file, ...changes }]));
  }
});

test("preview and download require matching attachment bytes, MIME type and size", async () => {
  for (const [type, bytes] of [
    ["application/pdf", Buffer.from("%PDF-1.4")],
    ["image/jpeg", Buffer.from("ffd8ff", "hex")],
    ["image/png", Buffer.from("89504e470d0a1a0a", "hex")],
  ]) {
    const blob = new Blob([bytes], { type });
    assert.equal(await matchesAttachment(blob, blob.size), true);
    assert.equal(await matchesAttachment(blob, blob.size + 1), false);
    assert.equal(await matchesAttachment(new Blob([bytes], { type: "text/html" }), blob.size), false);
    assert.equal(await matchesAttachment(new Blob(["<html>"], { type }), 6), false);
  }
  const large = new Blob(["%PDF-", new Uint8Array(maxFileBytes)], { type: "application/pdf" });
  assert.equal(await matchesAttachment(large, large.size), false);
});

test("the training example has distinct preview files in the order shown in the record", () => {
  assert.equal(samplePilot.canManage, false);
  assert.equal(sampleUsers.find(user => user.id === samplePilot.id)?.name, samplePilot.name);
  assert.equal(sampleTraining.member, samplePilot.id);
  assert.equal(Date.parse(sampleTraining.expires) - Date.parse(sampleTraining.notice), 30 * 86400000);
  assert.deepEqual(sampleTraining.files.map(attachmentUrl), [
    "/samples/c172-recurrent-training.pdf", "/samples/c172-review-notes.pdf",
  ]);
  for (const attachment of sampleTraining.files) {
    assert.equal(attachmentUrl({ ...attachment, id: "private-id" }), "/app/documents/files/private-id");
    const bytes = readFileSync(new URL("../public/samples/" + attachment.name, import.meta.url));
    assert.equal(bytes.length, attachment.size);
    assert.equal(fileType(bytes), "application/pdf");
    assert.ok(bytes.length <= maxFileBytes);
  }
});

function browse(filters = {}, records = sampleDocuments) {
  return browseDocuments(records, [samplePilot], "2026-12-27", {
    search: "", type: "All types", status: "All statuses",
    sort: { column: "expires", direction: "ascending" }, ...filters,
  }).map(item => item.record.kind);
}

test("grid and list use the same order and put undated documents last", () => {
  assert.deepEqual(browse(), ["medical", "training", "passport", "license"]);
  assert.deepEqual(browse({ sort: { column: "expires", direction: "descending" } }),
    ["passport", "training", "medical", "license"]);
  assert.equal(browse({ sort: { column: "files", direction: "descending" } })[0], "training");
  assert.equal(browse({ sort: { column: "name", direction: "ascending" } })[0], "medical");
});

test("combine document filters and search names, numbers, organizations and attachments", () => {
  assert.deepEqual(browse({ type: "Training", search: " TRAINING.PDF ", status: "Current" }), ["training"]);
  assert.deepEqual(browse({ type: "Passport", status: "Due soon" }), []);
  assert.deepEqual(browse({ search: "brooks", status: "Due soon" }), ["medical"]);
  assert.deepEqual(browse({ search: "blue horizon", status: "No expiration" }), ["license"]);
  assert.deepEqual(browse({ search: "demo-002" }), ["passport"]);
  assert.deepEqual(browse({}, [{ ...sampleTraining, member: "missing" }]), []);
});
