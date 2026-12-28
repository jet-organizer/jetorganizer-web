import type { Attachment } from "../crew/models/record";

type Counter = { seconds: number | null; cycles: number | null };
export type Readings = {
  registration: string; type: string; owner: string | null; serial: string | null;
  airframe: number | null; landings: number | null; fuel: number | null; unit: string;
  engines: (Counter & { position: number })[]; apu: Counter | null;
};
export type AtaOption = { id: string; code: string; name: string };
export type ReportOptions = {
  reporter: string;
  fleet: { id: string; registration: string; readings: Readings; station: string | null }[];
  chapters: (AtaOption & { sections: AtaOption[] })[];
};

type Report = {
  id: string;
  date: string;
  folio: string;
  station: string;
  reporter: string;
  detail: string;
  status: "Open" | "Closed" | "Voided";
  mwi: boolean;
  dmi: boolean;
  due: string | null;
  snapshot: Readings;
  ata: { chapter?: string; section?: string; chapterName?: string; sectionName?: string };
  attachments?: Attachment[];
};

// Keep permissions and file bytes out of the client list.
export function discrepancyRow(report: Report) {
  const { id, date, folio, station, reporter, status, detail, snapshot } = report;
  const { registration, type, owner, serial } = snapshot;
  const ata = [report.ata.chapter, report.ata.section].filter(Boolean).join("-");
  const classification = [report.ata.chapterName, report.ata.sectionName].filter(Boolean).join(" / ");
  const mwi = status !== "Voided" && report.mwi;
  const dmi = status !== "Voided" && report.dmi;
  return {
    id, date, folio, station, reporter, status, detail, registration, type, owner, serial, ata,
    classification, readings: report.snapshot,
    files: (report.attachments ?? []).map(({ id, name, size }) => ({ id, name, size, source: "maintenance" as const })),
    mwi, dmi, due: dmi ? report.due ?? "" : "",
    searchText: [station, ata && "ATA " + ata, type, mwi && "MWI", dmi && "DMI", classification].filter(Boolean).join(" "),
  };
}

export type Discrepancy = ReturnType<typeof discrepancyRow>;

export function matchesStatus(row: Discrepancy, status: string) {
  if (status === "MWI") return row.mwi;
  if (status === "DMI") return row.dmi;
  if (status === "Closed/DMI") return row.status === "Closed" && row.dmi;
  return row.status === status;
}

export function discrepancyTotals(rows: Discrepancy[]) {
  const totals = { Open: 0, Closed: 0, MWI: 0, DMI: 0 };
  for (const row of rows) {
    if (row.status !== "Voided") totals[row.status]++;
    if (row.mwi) totals.MWI++;
    if (row.dmi) totals.DMI++;
  }
  return totals;
}

export function readReport(form: FormData, today: string) {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const date = field("date");
  const day = new Date(date + "T00:00:00Z");
  const station = field("station");
  const detail = field("detail");
  const chapter = field("chapter") || null;
  const section = field("section") || null;
  const plane = field("plane");
  if (!plane) return { error: "Select an aircraft." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== date || date > today) {
    return { error: "Choose a valid write-up date on or before today (UTC)." };
  }
  if (!station || station.length > 120) return { error: "Enter a station of up to 120 characters." };
  if (!detail || detail.length > 12000) return { error: "Enter a discrepancy of up to 12,000 characters." };
  if (section && !chapter) return { error: "Choose an ATA chapter before selecting a section." };
  return { values: { plane_id: plane, station_code: station, reported_on: date, discrepancy: detail,
    ata_chapter: chapter, ata_section: section } };
}
