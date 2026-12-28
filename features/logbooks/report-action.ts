"use server";

import { revalidatePath } from "next/cache";
import { matchesAttachment, validateUploads } from "@/features/crew/models/record";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { readReport } from "./maintenance";

export async function reportMaintenance(requestKey: string, form: FormData) {
  const denied = "You cannot report on this aircraft. Reload to check your assignments.";
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return { error: denied };
  const input = readReport(form, new Date().toISOString().slice(0, 10));
  if (!input.values) return { error: input.error };
  const files = form.getAll("attachment");
  if (!files.every(file => file instanceof File)) return { error: "Invalid attachment." };
  const warning = validateUploads(files);
  if (warning) return { error: warning };
  const uploads = [];
  for (const file of files) {
    if (!await matchesAttachment(file, file.size)) return { error: "The attachment does not match its file type." };
    uploads.push({ name: file.name, mime: file.type, data: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }
  // The database rechecks current assignments under lock and derives the reporter from the session.
  const { data, error } = await session.client.rpc("submit_maintenance_report", {
    ...input.values, request_key: requestKey, uploads,
  });
  if (error?.code === "42501") return { error: denied };
  if (error?.code === "22023") return { error: "Check the ATA selection and report details. If you already submitted, reload the list before changing the report." };
  if (error?.code === "23514") return { error: "Check your attachment names, file types and sizes." };
  if (error || !data?.folio) return { error: "Unable to confirm this report. Retry without changing the details." };
  revalidatePath("/app/logbooks/maintenance");
  return { id: data.id as string, folio: data.folio as string };
}
