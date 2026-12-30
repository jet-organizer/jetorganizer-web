import assert from "node:assert/strict";
import test from "node:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { tripPdf } from "../features/logbooks/trip-pdf.ts";

const flight = {
  registration: "N123QA", aircraft_type: "AT45", number: "FLT-00042", version: 1, status: "Filled",
  brand: "Jet Labs", owner: "Miami Aviation", pilot: "Alex Morgan", origin: "KFLL", destination: "KOPF",
  unit: "LB", engines: 2, apu: true,
  context: {
    serial: "TEST-004", crew: [{ name: "Alex Morgan", role: "pic" }], passengers: ["Renée Pérez"],
    airframe: 362100, landings: 71, engineTimes: [325800, 290400, null], engineCycles: [62, 53, null],
    apuTime: 110520, apuCycles: 41,
  },
  details: {
    flown: "2026-12-28", out: "23:42", off: "23:44", on: "23:56", in: "23:58",
    flight_minutes: 12, block_minutes: 16, landing_day: 1, landing_night: 0, distance: 24,
    uplift: 670, uplift_amount: 100, uplift_unit: "GL", fuel_off: 3450, fuel_on: 3000, fuel_correction: 230,
    fuel_cause: "Maintenance Engine Run", engine_run: 180, remark: "Test flight",
  },
};

async function print(book) {
  const pdf = getDocument({ data: new Uint8Array(await tripPdf(book)), useWasm: false });
  try {
    const document = await pdf.promise;
    const pages = [];
    for (let i = 1; i <= document.numPages; i++) {
      const page = await document.getPage(i);
      assert.deepEqual(page.view, [0, 0, 792, 612]);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => item.str).join(" ").replace(/\s+/g, " "));
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

test("Trip sheet fits landscape Letter with measured opening balances and actual fuel", async () => {
  const pages = await print(flight);
  assert.equal(pages.length, 1);
  for (const value of ["12/28/2026", "FLT-00042", "TEST-004", "Renée Pérez", "100:35", "100:47", "90:42",
    "80:52", "30:42", "450.00", "230.00", "180.00", "Maintenance Engine Run", "0:16", "0:12"]) {
    assert.ok(pages[0].includes(value), value);
  }
});

test("Legacy entries leave unknown counters blank and amendments identify the effective version", async () => {
  const [sheet] = await print({ ...flight, context: null, status: "Amended", version: 2 });
  assert.match(sheet, /AMENDED \/ VERSION 2/);
  assert.doesNotMatch(sheet, /100:47|Renée Pérez/);
  assert.match(sheet, /450.00/);
});

test("Long manifests and remarks continue without losing text or void status", async () => {
  const passengers = Array.from({ length: 100 }, (_, i) => "Test passenger number " + i);
  const pages = await print({ ...flight, status: "Voided", context: { ...flight.context, passengers },
    details: { ...flight.details, remark: "More details. ".repeat(70) + "End of remarks" } });
  assert.ok(pages.length > 1);
  for (const page of pages) assert.match(page, /VOIDED/);
  assert.match(pages.join(" "), /Test passenger number 99/);
  assert.match(pages.join(" "), /End of remarks/);
});

test("imported totals print without inventing a pilot or day/night split", async () => {
  const [sheet] = await print({ ...flight, pilot: null, context: { ...flight.context, crew: [] },
    details: { ...flight.details, landing_day: undefined, landing_night: undefined, landing_total: 1 } });
  assert.match(sheet, /Total Aircraft Landings 72/);
  assert.doesNotMatch(sheet, /Alex Morgan/);
});
