import { join } from "node:path";
import PDFDocument from "pdfkit";
import type { Logbook, Values } from "./logbooks";

type Counter = number | null;
type Context = {
  serial: string | null; crew: { role: string; name: string }[]; passengers: string[];
  airframe: Counter; landings: Counter; engineTimes: Counter[]; engineCycles: Counter[];
  apuTime: Counter; apuCycles: Counter;
};
export type TripDocument = Pick<Logbook, "registration" | "aircraft_type" | "origin" | "destination" |
  "unit" | "engines" | "apu" | "status" | "version"> & {
  number: string; details: Values; context: Context | null; pilot: string | null;
  owner: string | null; brand: string | null; logo: string | null; ownerLogo: boolean;
};

const regular = join(process.cwd(), "node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf");
const bold = join(process.cwd(), "node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf");
const decimal = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "2-digit", day: "2-digit", year: "numeric" });
const dash = "—";
const fuel = (value?: number) => value == null ? dash : decimal.format(value);
const duration = (minutes?: Counter) => minutes == null ? dash :
  Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");
const carriedTime = (seconds?: Counter, added = 0) =>
  seconds == null ? dash : duration(Math.floor(seconds / 60) + added);
const total = (start?: Counter, added = 0) => start == null ? dash : start + added;
type CellValue = string | number | null | undefined;

export function tripPdf(book: TripDocument, logo?: Buffer): Promise<Buffer> {
  const doc = new PDFDocument({ size: "LETTER", layout: "landscape", margin: 0, bufferPages: true,
    font: regular, info: { Title: book.registration + " · " + book.number, Author: "JetOrganizer" } });
  doc.registerFont("body", regular).registerFont("label", bold);
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", chunk => chunks.push(chunk)).once("error", reject).once("end", () => resolve(Buffer.concat(chunks)));
  });
  const { details: v, context: c, unit } = book;
  const muted = "#465874", ink = "#1f2937", blue = "#1747bc", line = "#cad3df";
  const continuation: string[] = [];
  const left = 21, top = 22, width = 750;
  // Coordinates are in points within the printable area of landscape US Letter.
  function box(x: number, y: number, w: number, h: number, shade = false) {
    doc.rect(left + x, top + y, w, h).lineWidth(0.5);
    if (shade) doc.fillAndStroke("#f4f6f9", line);
    else doc.stroke(line);
  }
  function wrap(text: string, max: number) {
    const lines: string[] = [];
    for (const paragraph of text.split("\n")) {
      let current = "";
      for (const word of paragraph.split(/\s+/)) {
        const next = current ? current + " " + word : word;
        if (doc.widthOfString(next) <= max) { current = next; continue; }
        if (current) lines.push(current);
        current = "";
        for (const char of word) {
          if (doc.widthOfString(current + char) > max) { lines.push(current); current = ""; }
          current += char;
        }
      }
      lines.push(current);
    }
    return lines;
  }
  function label(x: number, y: number, w: number, h: number, value: CellValue,
    size = 8, strong = false, color = strong ? ink : muted, field = "") {
    const text = String(value ?? "").trim() || dash;
    doc.font(strong ? "label" : "body").fontSize(size).fillColor(color);
    let lines = wrap(text, w - 6);
    while (lines.length * size * 1.22 > h - 1 && size > 6.5) {
      size -= 0.25;
      doc.fontSize(size);
      lines = wrap(text, w - 6);
    }
    if (lines.length * size * 1.22 > h && field) {
      continuation.push(field + "\n" + text);
      lines = ["See next page"];
    }
    const start = top + y + (h - lines.length * size * 1.22) / 2;
    lines.forEach((s, i) => doc.text(s, left + x + (w - doc.widthOfString(s)) / 2,
      start + i * size * 1.22, { lineBreak: false }));
  }
  function cell(x: number, y: number, w: number, h: number, value: CellValue, heading = false, field = "") {
    box(x, y, w, h, heading);
    label(x, y, w, h, value, heading ? 7.8 : 8.4, heading, heading ? ink : muted, field);
  }
  function header() {
    box(0, 0, 150, 42);
    if (logo) doc.image(logo, left + 10, top + 6, { fit: [130, 30], align: "center", valign: "center" });
    else label(0, 0, 150, 42, book.brand ?? "JetOrganizer", 12, true, "#183359", "Operator");
    box(150, 0, 450, 42);
    label(150, 1, 450, 25, "AIRCRAFT TRIP LOGBOOK", 13, true);
    label(150, 23, 450, 14, book.status.toUpperCase() + "   /   VERSION " + book.version + "   /   UTC",
      7.5, true, book.status === "Voided" ? "#b42318" : muted);
    box(600, 0, 150, 42);
    label(600, 2, 150, 19, "LOG PAGE   " + book.number, 9, true, blue, "Log page");
    label(600, 20, 150, 18, "DATE   " + (v.flown ? date.format(new Date(v.flown)) : dash), 8.6, true);
  }
  header();
  const crew = (role: string) => c?.crew.filter(member => member.role === role).map(m => m.name).join(", ");
  ["Aircraft REG.", "Aircraft Type", "Aircraft S/N"].forEach((title, i) => {
    cell(75 * i, 42, 75, 19, title, true);
    cell(75 * i, 61, 75, 28, [book.registration, book.aircraft_type, c?.serial][i], false, title);
  });
  cell(0, 89, 225, 19, "Pilot flying at landing", true);
  cell(0, 108, 225, 29, book.pilot, false, "Pilot flying at landing");
  cell(225, 42, 262.5, 19, "Trip Crew", true);
  ["PIC", "SIC", "F/A", "Extra Crew"].forEach((title, i) => {
    const x = 225 + i % 2 * 131.25, y = i < 2 ? 61 : 99;
    cell(x, y, 131.25, 17, title, true);
    cell(x, y + 17, 131.25, 21, crew(["pic", "sic", "attendant", "extra"][i]), false, title);
  });
  cell(487.5, 42, 262.5, 19, "Operator(s) / Owner(s) / User(s) / Client(s)", true);
  cell(487.5, 61, 262.5, 76, book.owner, false, "Owner");

  const landings = v.landing_total ?? ((v.landing_day ?? 0) + (v.landing_night ?? 0));
  const used = v.fuel_used ?? (v.fuel_off != null && v.fuel_on != null ? v.fuel_off - v.fuel_on : undefined);
  const tripDate = v.flown ? date.format(new Date(v.flown)) : dash;
  ["Trip Date", "FROM", "TO", "Distance (NM)"].forEach((title, i) => {
    cell(i * 56.25, 137, 56.25, 36, title, true);
    cell(i * 56.25, 173, 56.25, 38, [tripDate, book.origin, book.destination, v.distance][i]);
  });
  ["OUT", "OFF", "IN", "ON"].forEach((title, i) => {
    const x = 225 + i % 2 * 38, row = Math.floor(i / 2);
    cell(x, 137 + row * 18, 38, 18, title, true);
    cell(x, 173 + row * 19, 38, 19, [v.out, v.off, v.in, v.on][i]);
  });
  cell(301, 137, 67, 36, "Landings", true);
  cell(301, 173, 67, 38, landings);
  cell(368, 137, 94, 36, "Fuel Uplifted", true);
  cell(368, 173, 56, 19, fuel(v.uplift_amount));
  cell(424, 173, 38, 19, v.uplift_unit);
  cell(368, 192, 56, 19, fuel(v.uplift));
  cell(424, 192, 38, 19, v.uplift == null ? dash : unit);
  cell(462, 137, 82, 36, "Correction (" + unit + ")", true);
  cell(462, 173, 82, 38, fuel(v.fuel_correction));
  cell(544, 137, 100, 36, "Fuel Used (" + unit + ")", true);
  cell(544, 173, 100, 38, fuel(used));
  ["OFF", "ON"].forEach((title, i) => {
    cell(644, 137 + i * 18, 106, 18, title + " (" + unit + ")", true);
    cell(644, 173 + i * 19, 106, 19, fuel(i ? v.fuel_on : v.fuel_off));
  });
  cell(0, 211, 225, 20, "Total Trip Times  ·  Block / Flight", true);
  cell(225, 211, 38, 20, duration(v.block_minutes));
  cell(263, 211, 38, 20, duration(v.flight_minutes));
  cell(301, 211, 243, 20, "Total Fuel Used (" + unit + ")", true);
  cell(544, 211, 206, 20, fuel(used));

  const airborne = v.flight_minutes ?? 0;
  function column(i: number, title: string, rows: [string, CellValue][]) {
    const x = i * 125, height = 171 / rows.length;
    cell(x, 231, 125, 24, title, true);
    rows.forEach(([name, value], j) => {
      cell(x, 255 + j * height, 67, height, name, true);
      cell(x + 67, 255 + j * height, 58, height, value);
    });
  }
  column(0, "Aircraft Times", [["Total Trip Time", duration(v.flight_minutes)], ["Amt. Fwd.", carriedTime(c?.airframe)],
    ["Total Aircraft Time", carriedTime(c?.airframe, airborne)]]);
  column(1, "Aircraft Landings", [["Total Trip Landings", landings], ["Amt. Fwd.", c?.landings],
    ["Total Aircraft Landings", total(c?.landings, landings)]]);
  for (let i = 0; i < 3; i++) {
    const active = i < book.engines;
    const time = active ? c?.engineTimes[i] : null, cycles = active ? c?.engineCycles[i] : null;
    column(i + 2, "Engine " + (i + 1) + " Times, Cycles & Prop Time", [
      ["Time", active ? duration(v.flight_minutes) : dash], ["Cycle(s)", active ? 1 : dash], ["Prop", dash],
      ["Amt. Fwd. Time", carriedTime(time)], ["Amt. Fwd. Cycle", cycles], ["Amt. Fwd. Prop", dash],
      ["TTL Time", carriedTime(time, airborne)], ["TTL Cycles", total(cycles, 1)], ["TTL Prop", dash],
    ]);
  }
  const apuTime = book.apu ? c?.apuTime : null, apuCycles = book.apu ? c?.apuCycles : null;
  column(5, "APU Time & Cycles", [
    ["Time", duration(v.apu_minutes)], ["Cycle(s)", v.apu_cycles],
    ["Amt. Fwd. Time", carriedTime(apuTime)], ["Amt. Fwd. Cycle", apuCycles],
    ["TTL Time", carriedTime(apuTime, v.apu_minutes)], ["TTL Cycles", total(apuCycles, v.apu_cycles)],
  ]);
  const notes = [v.remark, v.uplift_date && "Uplift date  " + date.format(new Date(v.uplift_date)),
    v.fuel_cause && "Correction  " + v.fuel_cause,
    v.engine_run != null && "Engine run estimate  " + fuel(v.engine_run) + " " + unit].filter(Boolean).join("\n");
  cell(0, 426, 440, 19, "Passenger List", true);
  cell(440, 426, 310, 19, "Remarks", true);
  cell(0, 445, 440, 95, c?.passengers.join("  ·  "), false, "Passenger List");
  cell(440, 445, 310, 95, notes, false, "Remarks");

  if (continuation.length) {
    doc.font("body").fontSize(10);
    const lines = wrap(continuation.join("\n\n"), width - 32);
    const pageCount = Math.ceil(lines.length / 32);
    const linesPerPage = Math.ceil(lines.length / pageCount);
    while (lines.length) {
      doc.addPage();
      header();
      cell(0, 42, width, 24, "Trip details continued", true);
      box(0, 66, width, 474);
      doc.font("body").fontSize(10).fillColor(ink);
      lines.splice(0, linesPerPage).forEach((text, i) => doc.text(text, left + 16, top + 78 + i * 14, { lineBreak: false }));
    }
  }
  const pages = doc.bufferedPageRange().count;
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    const footer = book.status === "Voided" ? "VOIDED  /  Activity reversed" : "JetOrganizer  /  " + book.registration;
    label(0, 542, 300, 21, footer, 7.5, true, book.status === "Voided" ? "#b42318" : muted);
    label(450, 542, 300, 21, book.number + "    /    Page " + (i + 1) + " of " + pages, 7.5);
  }
  doc.end();
  return result;
}
