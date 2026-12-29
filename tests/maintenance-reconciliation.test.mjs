import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { day, matchAta } from "../scripts/maintenance/bubble.mjs";
import { reconcile } from "../scripts/maintenance/reconcile.mjs";

const sample = fileURLToPath(new URL("./fixtures/maintenance-bubble", import.meta.url));
const cli = fileURLToPath(new URL("../scripts/maintenance/dry-run.mjs", import.meta.url));
const execute = (...args) => spawnSync(process.execPath, ["--experimental-strip-types", cli, ...args], { encoding: "utf8" });
const codes = report => report.findings.map(f => f.code);

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "jet-maintenance-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(sample, dir, { recursive: true });
  function change(name, edit) {
    const path = join(dir, name + ".json");
    const data = JSON.parse(readFileSync(path, "utf8"));
    edit(data);
    writeFileSync(path, JSON.stringify(data));
  }
  return { dir, change, check: () => reconcile(dir) };
}

test("reconstructs TEST-LB-28Q without reviving a resolved watch or inventing signatures", () => {
  const result = execute(sample);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report, reconcile(sample));
  assert.deepEqual(report.totals, { Open: 1, Closed: 1, MWI: 0, DMI: 0 });
  assert.deepEqual(report.entries[0].sequence.map(a => a.type), ["watch", "corrective"]);
  assert.deepEqual(report.entries[0].ata, { chapter: "33", section: "20" });
  assert.equal(report.numbers.candidate, "MNT-00084");
  assert.equal(report.numbers.flightReference, "FLT-00043");
  assert.deepEqual(codes(report), ["MISSING_SIGNATURE", "MISSING_SIGNATURE", "READING_ABOVE_CURRENT", "UNEXPECTED_COMPONENT"]);
  assert.deepEqual(report.findings[2], {
    code: "READING_ABOVE_CURRENT", path: "maintenance[1].engine2_minutes", historical: 4852, current: 4805,
  });
  assert.doesNotMatch(result.stdout, /demo-user|test-license|Test lamp|TEST-LB-28Q/);
});

test("a consistent open report passes without changing the export or flight series", t => {
  const { dir, change } = fixture(t);
  change("maintenance", rows => {
    rows.shift();
    const row = rows[0];
    row.engine2_min = 5;
    for (const field of ["hor", "min", "cycles"]) delete row["engine3_" + field];
    row["unique id"] = row._id;
    delete row._id;
    row["Created By"] = row.Creator;
    delete row.Creator;
  });
  for (const file of ["watch", "corrective"]) change(file, rows => rows.pop());
  change("context", c => { c.target.maintenance_logbook_starting_number = 101; });
  const snapshot = () => readdirSync(dir).map(name => [name, readFileSync(join(dir, name))]);
  const before = snapshot();
  const result = execute(dir);
  assert.equal(result.status, 0, result.stdout);
  assert.equal(JSON.parse(result.stdout).numbers.candidate, "MNT-00101");
  assert.deepEqual(snapshot(), before);
});

test("fails closed for unrelated tenants, registrations and aircraft", t => {
  const { change, check } = fixture(t);
  change("maintenance", rows => { rows[0].aircraft = "other"; });
  assert.throws(check, /out-of-scope/);
  change("maintenance", rows => { rows[0].aircraft = "plane"; rows[0].account = "other"; });
  assert.throws(check, /out-of-scope/);
  change("context", c => { c.target.account_id = "other"; });
  assert.throws(check, /identity/);
  change("context", c => { c.target.account_id = c.targetAccount; c.target.registration = "other"; });
  assert.throws(check, /identity/);
});

test("isolates prefixes, includes voids, flags internal gaps, collisions and stale counters", t => {
  const { change, check } = fixture(t);
  change("maintenance", rows => {
    rows.push({ ...rows[1], _id: "void", logbook_number: 90, logbook_formatted: "MNT-00090", status: ["Voided"] });
    rows.push({ ...rows[1], _id: "old", logbook_number: 999, logbook_formatted: "OLD-00999" });
    rows.push({ ...rows[1], _id: "copy" });
  });
  change("context", c => { c.target.folios = ["MNT-00082", "MNT-00102", "OLD-00998"]; });
  const result = check();
  assert.equal(result.numbers.candidate, "MNT-00103");
  assert.equal(result.numbers.highestSource, 90);
  assert.equal(result.totals.Open, 3);
  assert.deepEqual(result.findings.find(f => f.code === "SOURCE_GAP"), { code: "SOURCE_GAP", path: "maintenance", from: 84, to: 89 });
  for (const code of ["TARGET_COLLISION", "OTHER_PREFIX", "DUPLICATE_FOLIO", "SOURCE_COUNTER_MISMATCH", "STALE_TARGET_COUNTER"]) {
    assert.ok(codes(result).includes(code), code);
  }
});

test("withholds candidate numbers for ambiguous or exhausted series", t => {
  const { change, check } = fixture(t);
  change("aircraft", ([plane]) => { plane.log_maintenance_currentNumber = 100; });
  assert.equal(check().numbers.candidate, "MNT-00101");
  change("context", c => { c.target.folios = ["MNT-83"]; });
  assert.equal(check().numbers.candidate, null);
  change("context", c => { c.target.folios = []; c.target.maintenance_logbook_prefix = "OTHER"; });
  assert.equal(check().numbers.candidate, null);
  change("context", c => { c.target.maintenance_logbook_prefix = "MNT"; });
  change("maintenance", rows => { rows[1].logbook_number = 104; });
  assert.equal(check().numbers.candidate, null);
  change("maintenance", rows => { rows[1].logbook_number = 83; });
  change("aircraft", ([plane]) => { plane.log_maintenance_currentNumber = 2147483646; });
  assert.equal(check().numbers.candidate, null);
  assert.ok(codes(check()).includes("COUNTER_EXHAUSTED"));
});

test("rejects impossible dates, bad readings, broken action links and unmapped actors", t => {
  const { change, check } = fixture(t);
  assert.equal(day("2026-02-30"), null);
  assert.equal(day("2026-12-28T23:30:00-04:00"), "2026-12-29");
  change("context", c => { c.users[0].account = "other"; c.stations = {}; });
  change("watch", rows => { rows[0].date = "2026-12-30"; rows.push({ ...rows[0], logbook: "other" }); });
  change("corrective", rows => { rows[0]._id = "wrong"; });
  change("maintenance", rows => {
    Object.assign(rows[0], { date: "2026-02-29", status: ["Open"], engine2_min: 60, technician: "unknown" });
    Object.assign(rows[1], { current_fuel_on_board: -1, "signoff?": true, status: ["Unknown"] });
  });
  const result = codes(check());
  for (const code of ["DUPLICATE_ID", "INVALID_USER_MAPPING", "UNMAPPED_ACTION_USER", "UNMAPPED_REPORTER",
    "UNMAPPED_TECHNICIAN", "ORPHAN_ACTION", "INVALID_STATION", "ACTION_LINK_CONFLICT", "INVALID_REPORT_DATE",
    "INVALID_ACTION_DATE", "MISSING_OR_INVALID_READING", "INVALID_FUEL", "MISSING_SIGNOFF_HISTORY", "INVALID_STATUS",
    "STATUS_HISTORY_CONFLICT"]) assert.ok(result.includes(code), code);
});

test("uses UTC instants to flag reversed action history on the same day", t => {
  const { change, check } = fixture(t);
  change("watch", rows => { rows[0].date = "2026-12-28T09:00:00-04:00"; });
  change("corrective", rows => { rows[0].date = "2026-12-28T12:00:00Z"; });
  assert.ok(codes(check()).includes("ACTION_ORDER_CONFLICT"));
  assert.deepEqual(check().entries[0].sequence.map(a => a.type), ["corrective", "watch"]);
});

test("preserves three-digit ATA sections and requires an unambiguous chapter and section", () => {
  const chapter = { chapter_number: 33, description: "Lights" };
  const section = { ata_chapter_number: 33, section_number: 101, description: "Flight Compartment & Annunciator Pane" };
  assert.deepEqual(matchAta(chapter, section), { chapter: "33", section: "101" });
  assert.equal(matchAta(chapter, { ...section, ata_chapter_number: 34 }), null);
  const engine = { chapter_number: 72, description: "(R)Engine - Reciprocating" };
  assert.deepEqual(matchAta(engine), { chapter: "72-R" });
  assert.equal(matchAta(engine, { ata_chapter_number: 72, section_number: 0, description: "General" }), null);
});

test("checks deferred work, dates, missing inspections and contradictory states", t => {
  const { change, check } = fixture(t);
  change("maintenance", rows => Object.assign(rows[1], {
    DMI: true, status: ["Closed/DMI"], dmi_action: "defer", "DMI Category": "B",
    dmi_expire_date: "2026-12-27", "inspector_required?": true,
  }));
  assert.ok(codes(check()).includes("MISSING_ACTION"));
  change("deferrals", rows => rows.push({
    _id: "defer", logbook: "entry-83", date: "2026-12-29", detail: "Test deferral", Creator: "demo-user",
  }));
  const report = check();
  assert.equal(report.totals.DMI, 1);
  assert.ok(codes(report).includes("INVALID_DMI_TERMS"));
  assert.ok(codes(report).includes("MISSING_LICENSE"));
  assert.ok(report.findings.some(f => f.path.endsWith("signature_inspector")));
});

test("validates local file headers and sizes without leaking file references or following links", t => {
  const { dir, change, check } = fixture(t);
  const ref = "https://private.invalid/file?token=secret";
  writeFileSync(join(dir, "file.pdf"), "%PDF-1.7");
  writeFileSync(join(dir, "image.png"), Buffer.from("89504e470d0a1a0a", "hex"));
  writeFileSync(join(dir, "large.png"), Buffer.alloc(153601, 0));
  symlinkSync(join(dir, "file.pdf"), join(dir, "link.pdf"));
  change("context", c => { c.files = { [ref]: "file.pdf", sig: "image.png", bad: "../file", link: "link.pdf", big: "large.png" }; });
  change("maintenance", rows => { rows[1].documents = [ref, "unknown", "bad", "link", "big"]; });
  change("corrective", rows => { rows[0].signature = "sig"; });
  const report = check();
  assert.deepEqual(report.evidence, { attachments: 5, signatures: 1, checkedFiles: 2 });
  assert.equal(codes(report).filter(c => c === "FILE_UNREADABLE").length, 2);
  for (const code of ["FILE_NOT_MAPPED", "FILE_INVALID", "LEGACY_SIGNATURE_REVIEW"]) assert.ok(codes(report).includes(code));
  assert.doesNotMatch(JSON.stringify(report), /secret|file.pdf|image.png/);
});

test("checks part ownership, calibration dates and shared corrective attachment budget", t => {
  const { dir, change, check } = fixture(t);
  const part = {
    _id: "part", logbook_maintenance: "entry-82", "save?": true, part_number_off: "001", serial_number_off: "002",
    part_number_on: "003", serial_number_on: "004", calibrated_tool_due_date: "2027-01-01", attachments: ["tool"],
  };
  const bytes = Buffer.alloc(150 * 1024);
  bytes.write("%PDF-");
  writeFileSync(join(dir, "tool.pdf"), bytes);
  change("context", c => { c.files.tool = "tool.pdf"; });
  change("parts", rows => rows.push(part));
  assert.ok(!codes(check()).includes("INVALID_PART_OR_TOOL"));
  change("parts", rows => {
    rows[0].calibrated_tool_due_date = "2027-02-29";
    rows.push({ ...part, _id: "orphan", logbook_maintenance: "missing" });
  });
  change("corrective", rows => { rows[0].attachments = Array(6).fill("tool"); });
  const report = check();
  assert.equal(report.entries[0].parts, 1);
  for (const code of ["INVALID_PART_OR_TOOL", "ORPHAN_PART", "DUPLICATE_ATTACHMENT", "WORK_FILES_TOO_LARGE"]) {
    assert.ok(codes(report).includes(code));
  }
});

test("malformed or partial files and unsupported arguments stop before producing a report", t => {
  const { dir } = fixture(t);
  writeFileSync(join(dir, "maintenance.json"), "invalid private value");
  const result = execute(dir);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
  assert.doesNotMatch(result.stderr, /private value/);
  assert.equal(execute(sample, "--apply").status, 2);
  rmSync(join(dir, "aircraft.json"));
  assert.throws(() => reconcile(dir), /aircraft.json/);
});

function sourceReview(t) {
  const sample = fixture(t);
  sample.change("context", context => {
    context.registration = context.target.registration;
    context.targetAccount = null;
    context.target = null;
    context.users = context.users.map(({ sourceId, account }) => ({ sourceId, account }));
    context.inventory = {
      aircraft: ["plane"], maintenance: ["entry-82", "entry-83"], watch: ["watch-82"],
      corrective: ["work-82"], deferrals: [], parts: [], chapters: ["lights"], sections: ["cabin"],
    };
  });
  return sample;
}

test("source-only review verifies original IDs without fabricating Web mappings or a next folio", t => {
  const { change, dir } = sourceReview(t);
  change("aircraft", ([plane]) => { plane.engine2_minutes = 52; });
  change("maintenance", rows => {
    Object.assign(rows[0], { engine2_min: 52, engine3_hor: 0, engine3_min: 0, engine3_cycles: 0 });
    delete rows[0].mwi_action;
    delete rows[0].corrective_action;
  });
  change("context", c => c.inventory.watch.push("watch-82-early"));
  change("watch", rows => {
    rows[0].date = "2026-12-28T09:57:00-04:00";
    rows.push({ ...rows[0], _id: "watch-82-early", date: "2026-12-28T09:54:00-04:00" });
  });
  change("corrective", rows => { rows[0].date = "2026-12-28T09:57:00-04:00"; });
  const run = execute(dir);
  assert.equal(run.status, 1);
  const report = JSON.parse(run.stdout);
  assert.equal(report.mode, "source-only");
  assert.equal(report.result, "review");
  assert.deepEqual(report.totals, { Open: 1, Closed: 1, MWI: 0, DMI: 0 });
  assert.deepEqual(report.numbers, {
    lastBubble: 83, highestSource: 83, highestTarget: null, webNext: null, candidate: null, flightReference: "FLT-00043",
  });
  assert.deepEqual(report.entries[0].sequence.map(a => a.path), ["watch[1]", "watch[0]", "corrective[0]"]);
  assert.deepEqual(codes(report).sort(), [
    "TARGET_NOT_VERIFIED", "REPEATED_ACTION_TYPE", ...Array(3).fill("MISSING_ACTION_BACKLINK"),
    ...Array(3).fill("MISSING_SIGNATURE"), "UNEXPECTED_COMPONENT", "UNEXPECTED_COMPONENT",
  ].sort());
  assert.doesNotMatch(run.stdout, /watch-82|work-82|demo-user|test-license/);
});

test("scope errors stop source review before reporting any folios or inspecting files", t => {
  const { change, check, dir } = sourceReview(t);
  change("parts", rows => rows.push({ _id: "private-unrelated-id", logbook_maintenance: "entry-82" }));
  const run = execute(dir);
  assert.equal(run.status, 2);
  assert.equal(run.stdout, "");
  assert.doesNotMatch(run.stderr, /private-unrelated-id/);
  change("parts", rows => rows.pop());
  change("maintenance", rows => rows.push(rows[0]));
  assert.throws(check, /repeated record/);
  change("maintenance", rows => rows.pop());
  change("aircraft", rows => { rows[0]["unique id"] = rows[0]._id; rows[0]._id = "different-id"; });
  assert.throws(check, /Unexpected or repeated record/);
  change("aircraft", rows => { delete rows[0]._id; });
  change("context", c => { c.registration = "unrelated"; });
  assert.throws(check, /identity/);
  change("context", c => { c.registration = "TEST-LB-28Q"; c.sourceAccount = "other"; });
  assert.throws(check, /identity/);
});

test("source review cannot silently replace a partial target or a missing inventory", t => {
  const { change, check } = sourceReview(t);
  change("context", c => { delete c.target; });
  assert.throws(check, /complete target/);
  change("context", c => { c.target = null; c.users[0].id = "unexpected"; });
  assert.throws(check, /source users only/);
  change("context", c => { delete c.users[0].id; delete c.inventory.parts; });
  assert.throws(check, /inventory for parts/);
  change("context", c => { c.inventory.parts = []; c.inventory.watch.push("watch-82"); });
  assert.throws(check, /inventory for watch/);
  change("context", c => { delete c.inventory; });
  assert.throws(check, /inventory/);
});

test("a missing first report or missing action blocks numbering even when the last folio matches", t => {
  const { change, check } = fixture(t);
  change("context", c => {
    c.inventory = {
      aircraft: ["plane"], maintenance: ["earlier", "entry-82", "entry-83"], watch: ["watch-82", "missing-watch"],
      corrective: ["work-82"], deferrals: [], parts: [], chapters: ["lights"], sections: ["cabin"],
    };
  });
  const result = check();
  assert.equal(result.numbers.candidate, null);
  assert.equal(result.numbers.highestSource, result.numbers.lastBubble);
  assert.deepEqual(result.findings.filter(f => f.code === "INCOMPLETE_EXPORT"), [
    { code: "INCOMPLETE_EXPORT", path: "maintenance", expected: 3, actual: 2 },
    { code: "INCOMPLETE_EXPORT", path: "watch", expected: 2, actual: 1 },
  ]);
});
