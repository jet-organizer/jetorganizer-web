import assert from "node:assert/strict";
import test from "node:test";
import { discrepancyRow, readEdit, readReport, reportDetails } from "../features/logbooks/maintenance.ts";

function parse(overrides = {}) {
  const form = new FormData();
  const fields = { plane: "test", date: "2026-12-28", station: " KMIA ", detail: " Light ", ...overrides };
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return readReport(form, "2026-12-28");
}

test("Report payload excludes client identity, aircraft readings and counters", () => {
  assert.deepEqual(parse({ reporter: "other", fuel: "42", folio: "999" }).values, {
    plane_id: "test", reported_on: "2026-12-28", station_code: "KMIA", discrepancy: "Light",
    ata_chapter: null, ata_section: null,
  });
  for (const invalid of [{ plane: "" }, { station: "  " }, { station: "a".repeat(121) },
    { detail: "\t" }, { detail: "x".repeat(12001) }]) assert.ok(parse(invalid).error);
});

test("Write-up uses a real UTC day, allowing leap days but excluding tomorrow", () => {
  for (const date of ["", "2025-02-29", "2026-12-29", "2026-2-1", "2026-12-28T00:00Z"]) {
    assert.ok(parse({ date }).error);
  }
  assert.equal(parse({ date: "2024-02-29" }).values.reported_on, "2024-02-29");
});

test("Optional ATA keys retain leading zeros, long codes and the two engine variants", () => {
  assert.ok(parse({ section: "20" }).error);
  for (const [chapter, section] of [["33", "101"], ["72-T", "10-1"], ["72-R", "10-2"], ["00", "00"], ["300", ""]]) {
    const { values } = parse({ chapter, section });
    assert.equal(values.ata_chapter, chapter);
    assert.equal(values.ata_section, section || null);
  }
});

test("Report detail includes historical counters, searchable descriptions and only file metadata", () => {
  const row = discrepancyRow({ snapshot: { registration: "QA", fuel: 321 },
    ata: { chapter: "72", section: "10", chapterName: "Engine", sectionName: "Front Section" },
    attachments: [{ id: "one", name: "report.pdf", size: 10, data: "private" }] });
  assert.equal(row.ata, "72-10");
  assert.match(row.searchText, /Engine \/ Front Section/);
  assert.equal(row.readings.fuel, 321);
  assert.deepEqual(row.files, [{ id: "one", name: "report.pdf", size: 10, source: "maintenance" }]);
});

test("Edit accepts only report details, a required reason and explicit removals", () => {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    station: " KFLL ", detail: " Corrected ", chapter: "72-R", section: "10-2",
    plane: "other", date: "2026-01-01", folio: "999", reporter: "other", fuel: "123", revision: "other",
  })) form.set(name, value);
  for (const reason of ["", " \t ", "x".repeat(2001)]) {
    form.set("reason", reason);
    assert.match(readEdit(form).error, /reason/);
  }
  form.set("reason", " Confirmed station ");
  assert.deepEqual(readEdit(form).values.removed_files, []);
  form.append("remove", "first");
  form.append("remove", "second");
  assert.deepEqual(readEdit(form).values, {
    station_code: "KFLL", discrepancy: "Corrected", ata_chapter: "72-R", ata_section: "10-2",
    change_reason: "Confirmed station", removed_files: ["first", "second"],
  });
  form.delete("chapter");
  assert.ok(readEdit(form).error);
});

test("Edit keeps distinct catalog keys and requires a current, editable Open report", () => {
  const report = { snapshot: {}, status: "Open", revision: "original", canEdit: true,
    ata: { chapter: "72", section: "10", chapterId: "72-R", sectionId: "10-2" } };
  const row = discrepancyRow(report);
  assert.equal(row.canEdit, true);
  assert.deepEqual([row.ata, row.chapter, row.section], ["72-10", "72-R", "10-2"]);
  assert.equal(reportDetails({ ata: { chapter: "72" } }).chapter, "72");
  for (const override of [{ status: "Voided" }, { status: "Closed" }, { revision: null },
    { canEdit: undefined }, { canEdit: false, mwi: true }]) {
    assert.equal(discrepancyRow({ ...report, ...override }).canEdit, false);
  }
});
