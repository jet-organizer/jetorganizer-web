"use server";

import { revalidatePath } from "next/cache";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { validateSignature } from "./corrections";
import type { Inspection, InspectionDecision } from "./signoff";

export async function inspectionHistory(id: string): Promise<Inspection[] | null> {
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("maintenance_inspection_history", { report_id: id });
  return error ? null : data;
}

export async function reassignInspection(report: string, inspection: string, revision: number, inspector: string, reason: string) {
  const unavailable = "Reassignment unavailable. Check your access and the inspector’s eligibility.";
  if (!Number.isInteger(revision) || revision < 0 || !inspector) return unavailable;
  if (typeof reason !== "string" || !reason.trim() || reason.trim().length > 2000) {
    return "Enter a reason of up to 2,000 characters.";
  }
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return unavailable;
  const { data, error } = await session.client.rpc("reassign_maintenance_inspection", {
    report_id: report, inspection_id: inspection, expected_revision: revision,
    inspector_id: inspector, reason: reason.trim(),
  });
  if (error?.code === "40001") return "This inspection changed. Reopen the entry to see the current assignment.";
  if (error || data !== revision + 1) return unavailable;
  revalidatePath("/app/logbooks/maintenance");
  return null;
}

export async function reviewInspection(report: string, inspection: string, decision: InspectionDecision, revision?: number) {
  const session = await getScheduleSession();
  const unavailable = "Check your inspection assignment and both signers’ licenses. Reload to try again.";
  if (!session?.access.isAccount) return unavailable;
  if (decision.approve) {
    const warning = validateSignature(decision.strokes);
    if (warning) return warning;
    if (!decision.license || !decision.revision) return "Select an inspector license.";
  } else if (!decision.reason?.trim() || decision.reason.trim().length > 2000) {
    return "Enter a reason of up to 2,000 characters.";
  }
  const { data, error } = await session.client.rpc("review_maintenance_inspection", {
    report_id: report, inspection_id: inspection, approve: decision.approve,
    expected_revision: revision,
    return_reason: decision.approve ? null : decision.reason.trim(),
    license_id: decision.approve ? decision.license : null,
    license_revision: decision.approve ? decision.revision : null,
    strokes: decision.approve ? decision.strokes : null,
  });
  if (error?.code === "J1202") return "Draw a new signature before approving.";
  if (error?.code === "40001") return "This inspection changed. Reload the entry.";
  if (error || !data) return unavailable;
  revalidatePath("/app/logbooks/maintenance");
  return null;
}
