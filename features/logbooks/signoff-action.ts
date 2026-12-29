"use server";

import { revalidatePath } from "next/cache";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { validateSignature, type Point } from "./corrections";
import { maintenanceUploads } from "./maintenance-uploads";
import { readSignoff, type SignoffOptions } from "./signoff";

export async function signoffOptions(id: string): Promise<SignoffOptions | null> {
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("maintenance_signoff_options", { report_id: id });
  return error || !data ? null : data;
}

export async function signMaintenance(id: string, versions: string[], strokes: Point[], form: FormData) {
  const session = await getScheduleSession();
  const denied = "Check your Technician assignment, license and authorization for this action.";
  if (!session?.access.isAccount) return denied;
  const input = readSignoff(form, new Date().toISOString().slice(0, 10));
  if (!input.values) return input.error;
  const warning = validateSignature(strokes);
  if (warning) return warning;
  const files = await maintenanceUploads(form);
  if (!files.uploads) return files.error;
  const rpc = input.values.single_signature ? "sign_maintenance_action" : "request_maintenance_inspection";
  const { data, error } = await session.client.rpc(rpc, {
    report_id: id, expected_versions: versions, ...input.values, strokes, uploads: files.uploads,
  });
  if (error?.code === "42501") return "Reload and check assignments, licenses and inspection requirements.";
  if (error?.code === "40001") return "This entry changed. Reload and review it before signing.";
  if (error?.code === "J1202") return "This signature was used before. Clear it and sign again.";
  if (error?.code === "23514") return "Check your attachment names, file types and sizes.";
  if (error?.code === "22023") return "Check the execution date, work details and signature.";
  if (error || !data) return "Unable to confirm signoff. Reload to check the entry.";
  revalidatePath("/app/logbooks/maintenance");
  return null;
}
