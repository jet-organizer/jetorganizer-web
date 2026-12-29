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

export async function reviewInspection(report: string, inspection: string, decision: InspectionDecision) {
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
