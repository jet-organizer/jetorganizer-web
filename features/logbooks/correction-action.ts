"use server";

import { revalidatePath } from "next/cache";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { validateCorrection, type CorrectionInput, type SignedLog } from "./corrections";

export async function signedActions(id: string): Promise<SignedLog | null> {
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("maintenance_corrections", { report_id: id });
  return error || !Array.isArray(data?.actions) ? null : data;
}

export async function saveCorrection(id: string, input: CorrectionInput) {
  const session = await getScheduleSession();
  const denied = "Check your access, aircraft assignment and the signers’ current licenses.";
  if (!session?.access.isAccount) return denied;
  const warning = validateCorrection(input);
  if (warning) return warning;
  const client = session.client;
  const result = await submit();
  if (result.error?.code === "42501") return denied;
  if (result.error?.code === "40001" || result.error?.code === "23505") {
    return "This entry changed. Reopen it to review the latest version.";
  }
  if (result.error?.code === "J1202") return "This signature was used before. Clear it and sign again.";
  if (result.error?.code === "23514" || result.error?.code === "22023") {
    return "Check the proposed change, reason and required signatures.";
  }
  if (result.error || !result.data) return "Unable to confirm this change. Reload to check its status.";
  revalidatePath("/app/logbooks/maintenance");
  return null;

  function submit() {
    switch (input.kind) {
      case "request":
        return client.rpc("request_maintenance_correction", {
          report_id: id, expected_version: input.revision, expected_action: input.latest,
          proposed_detail: input.detail.trim(), change_reason: input.reason.trim(), strokes: input.strokes,
        });
      case "inspect":
        return client.rpc("inspect_maintenance_correction", {
          report_id: id, proposal_id: input.proposal, strokes: input.strokes,
        });
      case "approve":
      case "reject":
        return client.rpc("review_maintenance_correction", {
          report_id: id, proposal_id: input.proposal, approve: input.kind === "approve",
          rejection_reason: input.kind === "reject" ? input.reason.trim() : null,
        });
      default:
        throw new Error("Unknown correction action");
    }
  }
}
