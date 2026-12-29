"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { validateSignature, type Point } from "./corrections";
import { readRelease, type ReleaseOptions } from "./release";

export async function releaseOptions(id: string): Promise<ReleaseOptions | null> {
  if (!(await getVerifiedSession())?.profile) return null;
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("maintenance_release_options", { report_id: id });
  return error || !data ? null : data;
}

export async function signRelease(id: string, work: string, versions: string[], strokes: Point[], form: FormData) {
  const unavailable = "Release unavailable. Reload and check the entry, license and release authorization.";
  const stale = "The signed work changed. Reload and review it before signing.";
  const session = await getVerifiedSession();
  if (!session?.profile) return unavailable;
  const context = await releaseOptions(id);
  if (!context) return unavailable;
  if (context.work !== work || !Array.isArray(versions) || versions.length !== context.versions.length ||
      context.versions.some((v, i) => v !== versions[i])) return stale;
  const input = readRelease(form, context, new Date().toISOString().slice(0, 10));
  if (!input.values) return input.error;
  const warning = validateSignature(strokes);
  if (warning) return warning;
  const { data, error } = await session.client.rpc("sign_maintenance_release", {
    report_id: id, ...input.values, strokes,
  });
  if (error?.code === "J1202") return "This signature was used before. Clear it and sign again.";
  if (error?.code === "40001") return stale;
  if (error?.code === "42501") return unavailable;
  if (error || !data) return "Unable to confirm release. Reload to check the entry.";
  revalidatePath("/app/logbooks/maintenance");
  return null;
}
