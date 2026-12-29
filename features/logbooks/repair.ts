import type { TrackingOutcome } from "./tracking-mail";

export type SharedReport = {
  registration: string; folio: string; date: string; station: string; ata: string; detail: string;
};
export type RepairPreview = {
  local: boolean; configured: boolean;
  current: { revision: string; number: number; report: SharedReport } | null;
  vendors: { id: string; name: string }[];
  history: { id: string; number: number; at: string; actor: string; vendor: string; email: string;
    outcome: TrackingOutcome | "sending" }[];
};

export const repairSubject = "Maintenance Discrepancy Notification – Action Required";
export function repairBody(report: SharedReport, company: string, link: string, code: string) {
  return [
    "Dear " + company + ",", "", "Please review the following maintenance discrepancy.",
    "", "Aircraft: " + report.registration, "Folio: " + report.folio,
    "Date reported: " + report.date.split("-").slice(1).concat(report.date.slice(0, 4)).join("/"),
    "", report.detail, "", "Access discrepancy report (read-only):", link, "Access code: " + code,
    "The link expires in 72 hours. Please do not forward this email.",
  ].join("\n");
}
