"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { validateSignature, type Point } from "./corrections";
import { maintenanceUploads } from "./maintenance-uploads";
import { readParts } from "./parts";
import { readSignoff, type SignoffOptions } from "./signoff";

export async function signoffOptions(id: string): Promise<SignoffOptions | null> {
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("maintenance_signoff_options", { report_id: id });
  if (error || !data || (data.deferral && !(await getVerifiedSession())?.profile)) return null;
  return data;
}

export async function signMaintenance(id: string, versions: string[], strokes: Point[], form: FormData) {
  const session = await getScheduleSession();
  const denied = "Check your Technician assignment, license and authorization for this action.";
  if (!session?.access.isAccount) return denied;
  const resolving = form.get("operation") === "resolve_dmi";
  const options = resolving ? await signoffOptions(id) : null;
  if (resolving && (!options?.deferral || !Array.isArray(versions) ||
      options.versions.length !== versions.length || options.versions.some((v, i) => versions[i] !== v))) {
    return "DMI resolution unavailable. Reload and check the entry and your assignment.";
  }
  const input = readSignoff(form, new Date().toISOString().slice(0, 10), options?.deferral);
  if (!input.values) return input.error;
  const warning = validateSignature(strokes);
  if (warning) return warning;
  const records = readParts(form, input.values.operation);
  if (!records.parts) return records.error;
  const files = await maintenanceUploads(form, records.parts.length);
  if (!files.uploads) return files.error;
  const rpc = input.values.single_signature ? "sign_maintenance_action" : "request_maintenance_inspection";
  const { data, error } = await session.client.rpc(rpc, {
    report_id: id, expected_versions: versions, ...input.values, strokes,
    uploads: records.parts.length ? { parts: records.parts, files: files.uploads } : files.uploads,
  });
  if (error?.code === "42501") return "Reload and check assignments, licenses and inspection requirements.";
  if (error?.code === "40001") return "This entry changed. Reload and review it before signing.";
  if (error?.code === "J1202") return "This signature was used before. Clear it and sign again.";
  if (error?.code === "23514") return "Check your attachment names, file types and sizes.";
  if (error?.code === "22023" && records.parts.length) return "Check parts, calibration dates, work details and signature.";
  if (error?.code === "22023") return "Check the execution date, work details and signature.";
  if (error || !data) return "Unable to confirm signoff. Reload to check the entry.";
  revalidatePath("/app/logbooks/maintenance");
  return { work: String(data) };
}
