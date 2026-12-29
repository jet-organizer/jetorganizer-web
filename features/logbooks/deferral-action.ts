"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { validateSignature, type Point } from "./corrections";
import { readDeferral, type DeferralOptions } from "./deferral";
import { maintenanceUploads } from "./maintenance-uploads";

export async function deferralOptions(id: string): Promise<DeferralOptions | null> {
  if (!(await getVerifiedSession())?.profile) return null;
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("fc_deferral_options", { report_id: id });
  return error || !data ? null : data;
}

export async function signDeferral(id: string, versions: string[], strokes: Point[], form: FormData) {
  const denied = "Check your Pilot assignment, type rating and current licenses.";
  const context = await deferralOptions(id);
  if (!context) return denied;
  const stale = "This entry changed. Reload and review it before signing.";
  if (!Array.isArray(versions) || versions.length !== context.versions.length ||
      context.versions.some((v, i) => v !== versions[i])) return stale;
  const input = readDeferral(form, context.date, new Date().toISOString().slice(0, 10));
  if (!input.values) return input.error;
  const data = input.values;
  if (!context.licenses.some(c => c.record === data.license && c.revision === data.licenseRevision) ||
      (data.guidance === "internal" && !context.advisors.some(({ credential: c }) =>
        c.record === data.advisorLicense && c.revision === data.advisorRevision))) return denied;
  const warning = validateSignature(strokes);
  if (warning) return warning;
  const files = await maintenanceUploads(form);
  if (!files.uploads) return files.error;
  const session = await getVerifiedSession();
  if (!session?.profile) return denied;
  const result = await session.client.rpc("sign_fc_deferral", {
    report_id: id, expected_versions: versions, submission: data, strokes, uploads: files.uploads,
  });
  if (result.error?.code === "42501") return denied;
  if (result.error?.code === "40001") return stale;
  if (result.error?.code === "J1202") return "This signature was used before. Clear it and sign again.";
  if (result.error?.code === "23514") return "Check your attachments and signature.";
  if (result.error || !result.data) return "Unable to confirm the deferral. Reload to check the entry.";
  revalidatePath("/app/logbooks/maintenance");
  return null;
}
