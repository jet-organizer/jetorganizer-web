import { join } from "node:path";
import PDFDocument from "pdfkit";
import sharp from "sharp";
import type { PartRecord } from "./parts";

type Signature = {
  name: string; role: string; type: string; license: string; authority: string; signedAt: string; mask: string;
};
type Action = {
  kind: "report" | "watch" | "defer" | "corrective" | "resolve_dmi" | "release" | "void";
  actor: string; detail: string; version: number; signoff?: string; executed?: string;
  parts?: PartRecord[]; files: string[]; signature?: Signature; inspector?: Signature;
  deferral?: { category: string; due: string; days: string | number; mel: string; transfer: string; advisor: string; license: string };
  release?: { station: string; workVersion: number };
  amendment?: { reason: string; editor: string; reviewer: string; at: string };
};
export type MaintenanceDocument = {
  folio: string; date: string; reporter: string; station: string; registration: string; aircraftType: string;
  serial: string | null; brand: string; logo?: string; version: number; published: string; latest: string;
  historical: boolean; voided: boolean; test: boolean; chapter?: string; section?: string; actions: Action[];
};

const regular = join(process.cwd(), "node_modules/@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf");
const bold = join(process.cwd(), "node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf");
const date = (value?: string) => value ? new Date(value).toLocaleDateString("en-US", {
  timeZone: "UTC", month: "2-digit", day: "2-digit", year: "numeric",
}) : "-";
const utc = (value: string) => date(value) + " " + new Date(value).toISOString().slice(11, 19) + " UTC";
const names = { report: "Discrepancy", watch: "Watch item (MWI)", defer: "FC deferral",
  corrective: "Corrective action", resolve_dmi: "DMI resolution", release: "Airworthiness release", void: "Void" };

export function maintenanceStatus(book: MaintenanceDocument) {
  if (book.voided) return "VOIDED";
  let closed = false, mwi = false, dmi = false, released = false;
  for (const action of book.actions) {
    if (action.kind === "watch") mwi = true;
    if (action.kind === "corrective") { closed = true; mwi = false; }
    if (action.kind === "defer") { closed = true; dmi = true; }
    if (action.kind === "resolve_dmi") dmi = false;
    if (action.kind === "release") released = true;
  }
  return [closed ? "Closed" : "Open", mwi && "MWI", dmi && "DMI", released && "Released"].filter(Boolean).join(" / ");
}

// The SQL renderer supplies a 300 x 80 monochrome mask, least significant bit first.
async function signatureImage(signature: Signature) {
  const mask = Buffer.from(signature.mask, "base64");
  const pixels = Buffer.alloc(300 * 80, 255);
  let left = 300, right = -1, top = 80, bottom = -1;
  for (let i = 0; i < pixels.length; i++) {
    if (!(mask[i >> 3] & (1 << (i % 8)))) continue;
    const x = i % 300, y = Math.floor(i / 300);
    left = Math.min(x, left); right = Math.max(x, right);
    top = Math.min(y, top); bottom = Math.max(y, bottom);
    pixels[i] = 0;
  }
  if (right < 0) return;
  return sharp(pixels, { raw: { width: 300, height: 80, channels: 1 } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 }).png().toBuffer();
}

type Field = [string, string | null | undefined, number?];
export async function maintenancePdf(book: MaintenanceDocument, logo?: Buffer): Promise<Buffer> {
  const doc = new PDFDocument({ size: "LETTER", margin: 0, bufferPages: true, font: regular,
    // A second rendering of the same publication must match the confirmed preview byte for byte.
    info: { CreationDate: new Date(book.published),
      Title: book.registration + " · " + book.folio + " · Aircraft Technical Logbook", Author: "JetOrganizer" } });
  doc.registerFont("regular", regular).registerFont("bold", bold);
  const chunks: Buffer[] = [];
  const output = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", chunk => chunks.push(chunk)).once("error", reject).once("end", () => resolve(Buffer.concat(chunks)));
  });
  const x = 30, width = 552, bottom = 737;
  const ink = "#15191e", muted = "#484f57", line = "#bfc4ca", shade = "#eff1f3";
  const status = maintenanceStatus(book);
  const markers = [book.test && "TEST ONLY", book.historical && "HISTORICAL COPY", book.voided && "VOIDED"].filter(Boolean).join("   /   ");
  let y = 0;
  function text(value: string, left: number, top: number, size = 9, weight = "regular", color = ink) {
    doc.font(weight).fontSize(size).fillColor(color).text(value, left, top, { lineBreak: false });
  }
  function right(value: string, top: number, size = 9, weight = "regular", color = ink) {
    const w = doc.font(weight).fontSize(size).widthOfString(value);
    text(value, x + width - w, top, size, weight, color);
  }
  function rule(top: number) {
    doc.moveTo(x, top).lineTo(x + width, top).lineWidth(0.6).strokeColor(line).stroke();
  }
  function wrap(value: string, max: number, size: number, weight = "regular") {
    doc.font(weight).fontSize(size);
    const lines: string[] = [];
    for (const paragraph of value.replace(/\r\n?/g, "\n").split("\n")) {
      const chars = Array.from(paragraph.replace(/\t/g, "    "));
      if (!chars.length) lines.push("");
      for (let start = 0; start < chars.length;) {
        let lo = start + 1, hi = Math.min(chars.length, start + 512);
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (doc.widthOfString(chars.slice(start, mid).join("")) <= max) lo = mid;
          else hi = mid - 1;
        }
        let end = lo;
        if (lo < chars.length && chars[lo] !== " ") {
          for (let i = lo - 1; i > start; i--) if (chars[i] === " ") { end = i + 1; break; }
        }
        lines.push(chars.slice(start, end).join("").trimEnd());
        start = end;
        while (chars[start] === " ") start++;
      }
    }
    return lines;
  }
  function header() {
    text("Aircraft Technical Logbook", x, 24, 19, "bold");
    if (logo) doc.image(logo, x + width - 110, 22, { fit: [110, 27], align: "right", valign: "center" });
    else {
      const brand = book.brand || "JetOrganizer";
      let size = 12;
      while (size > 7 && doc.font("bold").fontSize(size).widthOfString(brand) > 250) size--;
      right(wrap(brand, 250, size, "bold")[0], 29, size, "bold");
    }
    text([book.registration, book.folio, "Rev. " + book.version].join("   /   "), x, 55, 10, "bold");
    right(status, 55, 10, "bold");
    doc.rect(x, 74, width, 19).fill(ink);
    text(markers || "MAINTENANCE RECORD", x + 8, 78, 8, "bold", "#ffffff");
    right("Published " + utc(book.published) + "   ", 78, 8, "regular", "#ffffff");
    y = 104;
  }
  function ensure(space: number) {
    if (y + space <= bottom) return false;
    doc.addPage();
    header();
    return true;
  }
  function heading(title: string, note = "", reserve = 24) {
    ensure(30 + reserve);
    y += 5;
    doc.rect(x, y, width, 21).fill(shade);
    text(title, x + 7, y + 4, 10, "bold");
    if (note) right(note + "   ", y + 5, 8, "regular", muted);
    y += 21;
  }
  function paragraph(value: string, title: string, small = false) {
    const size = small ? 8 : 9.5, step = small ? 11 : 13;
    const lines = wrap(value, width - 16, size);
    y += 6;
    for (const part of lines) {
      if (ensure(step + 4)) { heading(title + " (continued)"); y += 6; }
      text(part, x + 8, y, size, "regular", small ? muted : ink);
      y += step;
    }
    y += 4;
  }
  function fields(items: Field[], partsHeading?: string) {
    const unit = width / items.reduce((sum, item) => sum + (item[2] ?? 1), 0);
    const cells = items.map(([label, value, span]) => {
      const w = unit * (span ?? 1);
      return { label, w, lines: wrap(value || "-", w - 15, 9) };
    });
    const height = 23 + Math.max(...cells.map(c => c.lines.length)) * 11;
    if (partsHeading) heading("Parts and tools", partsHeading, height);
    else ensure(height);
    let left = x;
    for (const cell of cells) {
      if (left > x) doc.moveTo(left, y + 4).lineTo(left, y + height - 4).lineWidth(0.5).strokeColor(line).stroke();
      text(cell.label, left + 7, y + 4, 7.5, "bold", muted);
      cell.lines.forEach((v, i) => text(v, left + 7, y + 16 + i * 11));
      left += cell.w;
    }
    y += height;
    rule(y);
  }
  async function signatures(action: Action, title: string) {
    const people = [action.signature, action.inspector].filter((s): s is Signature => !!s);
    if (!people.length) return;
    const col = width / people.length;
    const blocks = await Promise.all(people.map(async (sig, i) => {
      const label = i ? "Inspector" : action.kind === "release" ? "Released by" : sig.role === "pilot" ? "Pilot" : "Technician";
      const lines = [label + " · " + (sig.name || action.actor), [sig.type, sig.license, sig.authority].filter(Boolean).join(" · "),
        utc(sig.signedAt)].flatMap(v => wrap(v, col - 107, 8));
      return { lines, image: await signatureImage(sig) };
    }));
    const height = 13 + Math.max(...blocks.map(b => b.lines.length)) * 11;
    if (ensure(height)) heading(title + " (signatures)", "", height);
    rule(y);
    blocks.forEach(({ lines, image }, i) => {
      const left = x + i * col;
      lines.forEach((v, j) => text(v, left + 7, y + 6 + j * 11, 8, j ? "regular" : "bold"));
      if (image) doc.image(image, left + col - 95, y + 6, { fit: [84, height - 12], align: "center", valign: "center" });
    });
    y += height;
    rule(y);
  }
  header();
  fields([["Aircraft registration", book.registration], ["Aircraft type", book.aircraftType],
    ["Serial number", book.serial], ["Reported by", book.reporter, 1.5]]);
  fields([["Entry date", date(book.date)], ["Station", book.station, 1.5], ["ATA chapter", book.chapter], ["ATA section", book.section]]);
  for (const action of book.actions.filter(a => a.kind !== "release")) {
    const title = action.signoff === "resolve_watch" ? "Watch resolution" : names[action.kind];
    heading(title, [action.executed && date(action.executed), "Version " + action.version].filter(Boolean).join("   /   "),
      action.deferral ? 100 : action.signature ? 72 : 24);
    if (action.deferral) {
      const d = action.deferral;
      fields([["DMI category", d.category], ["Days", d.days?.toString()], ["Expiration date", date(d.due)], ["MEL reference", d.mel, 1.3],
        ["Transfer number", d.transfer, 1.3]]);
      fields([["Advisor", d.advisor], ["Advisor license", d.license]]);
    }
    paragraph(action.detail, title);
    if (action.files.length) paragraph("Attachments: " + action.files.join(", "), title, true);
    if (action.amendment) {
      const a = action.amendment;
      paragraph([a.editor && "Edited by " + a.editor, a.reviewer && "Approved by " + a.reviewer,
        utc(a.at), a.reason].filter(Boolean).join(" · "), title, true);
    }
    action.parts?.forEach((part, index) => {
      fields([["P/N off", part.partOff], ["S/N off", part.serialOff], ["P/N on", part.partOn], ["S/N on", part.serialOn],
        ["Calibrated tool", part.tool, 1.4], ["Tool due date", date(part.due), 1.3]],
        title + "   /   Part " + (index + 1));
    });
    await signatures(action, title);
  }
  const release = book.actions.find(a => a.kind === "release");
  if (!book.actions.some(action => action.parts?.length)) {
    ensure(release ? 178 : 120);
    heading("Parts and tools");
    fields([["P/N off", null], ["S/N off", null], ["P/N on", null], ["S/N on", null],
      ["Calibrated tool", null, 1.4], ["Tool due date", null, 1.3]]);
  }
  heading("Airworthiness release", release ? "Version " + release.version : "Not issued", release ? 88 : 34);
  fields([["Type of inspection", release?.detail, 2], ["Station", release?.release?.station],
    ["Release date", release && date(release.executed)], ["Work version", release?.release?.workVersion?.toString()]]);
  if (release) await signatures(release, "Airworthiness release");
  const pages = doc.bufferedPageRange().count;
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    rule(748);
    text([book.registration, book.folio, "Rev. " + book.version, markers].filter(Boolean).join("   /   "), x, 755, 8, "bold", muted);
    right("Page " + (i + 1) + " of " + pages, 755, 8, "bold", muted);
  }
  doc.end();
  return output;
}
