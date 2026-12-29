import type { PartRecord, WorkAttachment } from "./parts";

export const signoffLabels = {
  corrective: "Corrective action", watch: "Watch item (MWI)", resolve_watch: "Resolve watch item",
};
export type Operation = keyof typeof signoffLabels;
export type LicenseChoice = {
  operation: Operation; type: string; id: string | null; revision: string | null;
  number: string | null; authority: string | null; issued: string | null; expires: string | null;
};
export type DeferredItem = {
  id: string; category: string; due: string; date: string; mel: string; transfer: string;
  pilot: string; detail: string;
};
export type SignoffOptions = {
  deferral?: DeferredItem | null;
  technician: string;
  required?: Operation[];
  inspectors?: { id: string; name: string; operation: Operation }[];
  returned?: { parts?: PartRecord[]; operation: Operation; detail: string; date: string; reason: string } | null;
  versions: string[];
  earliest: string;
  watches: { id: string; date: string | null; actor: string; detail: string }[];
  choices: LicenseChoice[];
};

export function signoffChoices(options: SignoffOptions, operation: string, date: string) {
  return options.choices.filter(choice => choice.operation === operation && choice.id && choice.revision &&
    choice.issued && choice.issued <= date && (!choice.expires || choice.expires >= date));
}

export function readSignoff(form: FormData, today: string, deferral?: DeferredItem | null) {
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const operation = value("operation");
  const date = value("date");
  const detail = value("detail");
  const day = new Date(date + "T00:00:00Z");
  if (deferral ? operation !== "resolve_dmi" : !Object.hasOwn(signoffLabels, operation)) {
    return { error: "Select a signoff action." };
  }
  if (deferral && date < deferral.date) return { error: "Resolution cannot precede the deferral." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== date || date > today) {
    return { error: "Choose a valid execution date on or before today (UTC)." };
  }
  if (!detail || detail.length > 12000) return { error: "Enter work details of up to 12,000 characters." };
  if (!value("license") || !value("licenseRevision")) return { error: "Select a current license for this action." };
  const inspection = value("inspection") === "yes";
  const inspector = value("inspector");
  if (inspection && (!inspector || value("singleSignature") === "yes")) return { error: "Choose an inspector for this work." };
  if (!inspection && value("singleSignature") !== "yes") return { error: "Confirm this work does not require a second signature." };
  return { values: {
    operation, executed_on: date, description: detail, license_id: value("license"),
    license_revision: value("licenseRevision"), single_signature: !inspection,
    ...(inspection ? { inspector_id: inspector } : {}),
  } };
}

export type Inspection = {
  deferral?: DeferredItem | null;
  id: string; operation: Operation; date: string; detail: string;
  technician: string; licenseType: string; signedAt: string; inspector: string;
  decision: "pending" | "approved" | "returned"; decidedAt: string | null; reason: string | null;
  parts?: PartRecord[]; attachments: WorkAttachment[];
  canReview: boolean;
  assignmentRevision?: number;
  replacements?: { id: string; name: string }[] | null;
  reassignments?: { revision: number; from: string; to: string; actor: string; at: string; reason: string }[];
  licenses: { id: string; revision: string; type: string; number: string; authority: string }[];
};

export type InspectionDecision =
  | { approve: true; license: string; revision: string; strokes: import("./corrections").Point[] }
  | { approve: false; reason: string };
