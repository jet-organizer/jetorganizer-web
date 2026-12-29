import assert from "node:assert/strict";
import test from "node:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { maintenancePdf, maintenanceStatus } from "../features/logbooks/maintenance-pdf.ts";

const report = { kind: "report", detail: "Cabin reading light", files: ["evidence.jpg"], version: 1 };
const book = {
  folio: "MNT-00042", date: "2026-12-28", registration: "N42QA", aircraftType: "AT45", serial: "S-42",
  station: "OPF / KOPF", chapter: "33", section: "101", reporter: "Renée Pérez", brand: "Jet Labs",
  version: 1, published: "2026-12-28T23:15:16-04:00", test: true, actions: [report],
};
const mask = Buffer.alloc(3000);
mask.fill(255, 5, 10);
const signature = { name: "QA Technician", type: "A&P", license: "QA-ONLY", authority: "Test",
  role: "technician", signedAt: "2026-12-28T23:15:16-04:00", mask: mask.toString("base64") };
const watch = { kind: "watch", version: 1, files: [], detail: "Monitor", signature };
const deferral = { kind: "defer", version: 1, detail: "Deferred", files: [],
  deferral: { category: "B", due: "2026-12-31", days: 3, mel: "QA-MEL", transfer: "TX-42", advisor: "QA Advisor", license: "A-01" },
  signature: { ...signature, role: "pilot", name: "QA Pilot" } };
const fixed = { kind: "corrective", detail: "Test lamp changed", signature, version: 2, files: [],
  amendment: { editor: "Tech", reviewer: "QA Reviewer", reason: "Updated note", at: book.published },
  inspector: { ...signature, name: "QA Inspector", license: "INS-42" } };

async function pages(values) {
  const task = getDocument({ data: new Uint8Array(await maintenancePdf({ ...book, ...values })), useWasm: false });
  try {
    const pdf = await task.promise;
    const output = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      assert.deepEqual(page.view, [0, 0, 612, 792]);
      const items = (await page.getTextContent()).items.filter(item => item.str?.trim());
      for (const item of items) {
        assert.ok(item.transform[4] >= 29 && item.transform[4] + item.width <= 584, item.str);
        assert.ok(item.transform[5] > 20 && item.transform[5] < 775, item.str);
      }
      output.push(items.map(i => i.str).join(" "));
    }
    return output;
  } finally {
    await task.destroy();
  }
}

test("The technical logbook prints the saved report with its own folio, ATA and no inferred release", async () => {
  const result = await pages({});
  assert.equal(result.length, 1);
  for (const field of ["Aircraft Technical Logbook", "MNT-00042", "N42QA", "TEST ONLY", "Open", "101",
    "Renée Pérez", "OPF / KOPF", "Cabin reading light", "evidence.jpg", "Parts and tools", "Not issued"]) {
    assert.ok(result[0].includes(field), field);
  }
});

test("A published correction retains signers, inspection evidence, UTC and an independent release", async () => {
  const release = { kind: "release", version: 1, executed: "2026-12-29", signature, files: [],
    detail: "Visual inspection", release: { station: "KMIA", workVersion: 2 } };
  const result = await pages({ version: 5, test: false, actions: [report, watch, fixed, release] });
  const all = result.join(" ");
  for (const value of ["Closed / Released", "QA Inspector", "INS-42", "QA Technician", "Updated note",
    "QA Reviewer", "Visual inspection", "KMIA", "12/29/2026 03:15:16 UTC"]) assert.ok(all.includes(value), value);
  assert.doesNotMatch(all, /TEST ONLY|Not issued|HISTORICAL/);
});

test("Historical DMI and MWI states are derived from the selected actions", async () => {
  const actions = [report, watch, deferral];
  assert.equal(maintenanceStatus({ actions }), "Closed / MWI / DMI");
  assert.equal(maintenanceStatus({ actions: [...actions, { ...fixed, kind: "resolve_dmi" }] }), "Closed / MWI");
  const all = (await pages({ version: 3, historical: true, actions })).join(" ");
  for (const value of ["HISTORICAL COPY", "QA-MEL", "TX-42", "12/31/2026", "QA Advisor", "QA Pilot"]) {
    assert.ok(all.includes(value), value);
  }
});

test("Long narratives paginate with consistent identity, void marks and complete words", async () => {
  const result = await pages({ voided: true, historical: true, version: 7, actions: [
    { ...report, detail: "Check cabin equipment. ".repeat(380) + "X".repeat(800) + " FINAL LINE" }, fixed,
  ] });
  assert.ok(result.length > 1);
  for (const [i, page] of result.entries()) {
    for (const value of ["MNT-00042", "Rev. 7", "TEST ONLY", "VOIDED", "HISTORICAL COPY", "Page " + (i + 1) + " of " + result.length]) {
      assert.ok(page.includes(value), value);
    }
  }
  assert.match(result.join(" "), /FINAL LINE/);
  assert.match(result.join(" "), /Test lamp changed/);
});

test("Parts print with their corrective work and long records stay within the page", async () => {
  const parts = Array.from({ length: 15 }, (_, index) => ({
    partOff: "P-" + index, serialOff: "S-001", partOn: index === 3 ? "W".repeat(120) : "P-ON",
    serialOn: "S-002", tool: "Gauge-" + index, due: "2027-01-31",
  }));
  const result = await pages({ actions: [report, { ...fixed, parts }] });
  assert.ok(result.length > 1);
  const printed = result.join(" ");
  for (const text of ["S-001", "P-ON", "S-002", "Gauge-14", "01/31/2027", "Part 15"]) assert.ok(printed.includes(text), text);
  assert.equal(printed.match(/Parts and tools/g).length, parts.length);
});
