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

type Classification = {
  chapter?: string; section?: string; chapterName?: string; sectionName?: string;
  chapterId?: string; sectionId?: string;
};

type Report = {
  revision?: string;
  version?: number;
  canEdit?: boolean;
  canSignoff?: boolean;
  canResolveDmi?: boolean;
  releaseAuthorized?: boolean;
  releaseWork?: string | null;
  released?: boolean;
  pilot?: boolean;
  inspection?: "Awaiting inspection" | "Returned" | null;
  hasInspections?: boolean;
  canInspect?: boolean;
  canReassign?: boolean;
  signed?: boolean;
  correction?: "Awaiting inspector" | "Pending review" | null;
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
  ata: Classification;
  attachments?: Attachment[];
};

export type ReportVersion = Pick<Report, "date" | "station" | "detail" | "ata" | "attachments"> & {
  version: number; editor: string; reason: string | null;
};

export function reportDetails({ ata: codes, attachments }: Pick<Report, "ata" | "attachments">) {
  return {
    ata: [codes.chapter, codes.section].filter(Boolean).join("-"),
    classification: [codes.chapterName, codes.sectionName].filter(Boolean).join(" / "),
    chapter: codes.chapterId ?? codes.chapter ?? "",
    section: codes.sectionId ?? codes.section ?? "",
    files: (attachments ?? []).map(({ id, name, size }) => ({ id, name, size, source: "maintenance" as const })),
  };
}

// Forward only the specific capability, never raw roles or file bytes.
export function discrepancyRow(report: Report, testDate?: string, repairSent?: boolean) {
  const { id, date, folio, station, reporter, status, detail, snapshot } = report;
  const { registration, type, owner, serial } = snapshot;
  const details = reportDetails(report);
  const { ata, classification } = details;
  const mwi = status !== "Voided" && report.mwi;
  const dmi = status !== "Voided" && report.dmi;
  const released = status === "Closed" && report.released === true;
  const releaseAuthorized = !!testDate && report.releaseAuthorized === true && !released &&
    !report.correction && !report.inspection && !!report.revision && status !== "Voided";
  const localDmi = !!testDate && status === "Closed" && dmi && !report.correction;
  const reviewing = (status === "Open" || localDmi) && report.inspection === "Awaiting inspection";
  return {
    id, date, folio, station, reporter, status, detail, registration, type, owner, serial,
    ...details, readings: snapshot, revision: report.revision, version: report.version,
    signed: report.signed === true, correction: report.correction,
    inspection: report.inspection, hasInspections: report.hasInspections === true,
    released, releaseAuthorized,
    canRepair: status === "Open" || dmi, hasRepairs: repairSent !== undefined, repairSent: repairSent === true,
    repairSimulated: !!testDate && repairSent === true,
    releaseWork: releaseAuthorized && status === "Closed" && !mwi && !dmi && report.signed
      ? report.releaseWork ?? null : null,
    canInspect: reviewing && report.canInspect === true,
    canReassign: reviewing && !report.correction && report.canReassign === true,
    canResolveDmi: localDmi && !reviewing && report.canResolveDmi === true && !!report.revision,
    canSignoff: status === "Open" && report.inspection !== "Awaiting inspection" && report.canSignoff === true && !!report.revision,
    canDefer: !!testDate && report.pilot === true && status === "Open" && !dmi && !report.inspection &&
      !report.correction && !!report.revision,
    expired: !!testDate && dmi && !!report.due && report.due < testDate,
    canEdit: status === "Open" && !report.inspection && !report.signed && !report.correction && report.canEdit === true && !!report.revision,
    mwi, dmi, due: dmi ? report.due ?? "" : "",
    searchText: [station, ata && "ATA " + ata, type, mwi && "MWI", dmi && "DMI", classification].filter(Boolean).join(" "),
  };
}

export type Discrepancy = ReturnType<typeof discrepancyRow>;

export function matchesStatus(row: Discrepancy, status: string) {
  if (status === "Awaiting inspection" || status === "Returned") return row.inspection === status;
  if (status === "Awaiting inspector" || status === "Pending review") return row.correction === status;
  if (status === "MWI") return row.mwi;
  if (status === "Expired") return row.expired;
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

function readDetails(form: FormData) {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const station = field("station");
  const detail = field("detail");
  const chapter = field("chapter") || null;
  const section = field("section") || null;
  if (!station || station.length > 120) return { error: "Enter a station of up to 120 characters." };
  if (!detail || detail.length > 12000) return { error: "Enter a discrepancy of up to 12,000 characters." };
  if (section && !chapter) return { error: "Choose an ATA chapter before selecting a section." };
  return { values: { station_code: station, discrepancy: detail, ata_chapter: chapter, ata_section: section } };
}

export function readReport(form: FormData, today: string) {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const date = field("date");
  const day = new Date(date + "T00:00:00Z");
  const plane = field("plane");
  if (!plane) return { error: "Select an aircraft." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== date || date > today) {
    return { error: "Choose a valid write-up date on or before today (UTC)." };
  }
  const details = readDetails(form);
  if (!details.values) return { error: details.error };
  return { values: { ...details.values, plane_id: plane, reported_on: date } };
}

export function readEdit(form: FormData) {
  const details = readDetails(form);
  if (!details.values) return { error: details.error };
  const reason = String(form.get("reason") ?? "").trim();
  if (!reason || reason.length > 2000) return { error: "Enter a reason of up to 2,000 characters." };
  return { values: { ...details.values, change_reason: reason, removed_files: form.getAll("remove").map(String) } };
}
