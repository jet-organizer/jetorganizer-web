import type { PartRecord, WorkAttachment } from "./parts";

export const actionNames = {
  watch: "Watch item", corrective: "Corrective action", defer: "Deferral",
  resolve_dmi: "DMI resolution", release: "Airworthiness release",
};

export type Proposal = {
  id: string; version: number; decision: "pending" | "approved" | "rejected";
  before: string; after: string; reason: string; requester: string; requestedAt: string;
  signedAt: string; inspector: string | null; inspectedAt: string | null;
  reviewer: string | null; reviewedAt: string | null; rejection: string | null;
  canInspect: boolean; canReview: boolean; needsInspector: boolean; stale: boolean;
};

export type SignedAction = {
  id: string; version: number; kind: keyof typeof actionNames; detail: string;
  actor: string; signedAt: string; inspector: boolean; canRequest: boolean; ownAction: boolean;
  inspectorName?: string; inspectedAt?: string;
  release?: {
    station: string; license: string; type: string; authority: string; workVersion: number; workDetail: string;
  } | null;
  deferral?: {
    category: string; due: string; mel: string; transfer: string; guidance: string;
    advisor: string; advisorLicense: string; license: string;
  } | null;
  executionDate?: string; signoff?: string; parts?: PartRecord[]; attachments?: WorkAttachment[];
  history: Proposal[];
};
export type SignedLog = { latest: string; actions: SignedAction[] };
export type CorrectionTask = { action: SignedAction } & (
  | { kind: "request"; latest: string }
  | { kind: "inspect" | "review"; proposal: Proposal }
);

export type Point = { x: number; y: number; start?: true };
export type CorrectionInput =
  | { kind: "request"; revision: string; latest: string; detail: string; reason: string; strokes: Point[] }
  | { kind: "inspect"; proposal: string; strokes: Point[] }
  | { kind: "approve"; proposal: string }
  | { kind: "reject"; proposal: string; reason: string };

export function validateCorrection(input: CorrectionInput) {
  if (input.kind === "request" && (typeof input.detail !== "string" || !input.detail.trim() || input.detail.trim().length > 12000)) {
    return "Enter corrected text of up to 12,000 characters.";
  }
  if ((input.kind === "request" || input.kind === "reject") &&
      (typeof input.reason !== "string" || !input.reason.trim() || input.reason.trim().length > 2000)) {
    return "Enter a reason of up to 2,000 characters.";
  }
  if (input.kind === "request" || input.kind === "inspect") {
    return validateSignature(input.strokes);
  }
  return null;
}

export function validateSignature(points: Point[]) {
  if (!Array.isArray(points) || points.length < 3 || points.length > 2000 ||
      points.some(p => !p || !Number.isInteger(p.x) || !Number.isInteger(p.y) ||
        p.x < 0 || p.x > 600 || p.y < 0 || p.y > 160) ||
      new Set(points.map(p => p.x + "," + p.y)).size < 3 ||
      new Set(points.filter(p => !p.start).map(p => p.x + "," + p.y)).size < 2) return "Draw a new signature.";
  const length = points.reduce((sum, p, i) => !i || p.start ? sum :
    sum + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y), 0);
  if (length < 10) return "Draw a new signature.";
  return null;
}
