"use server";

import { revalidatePath } from "next/cache";
import { matchesAttachment, validateUploads } from "@/features/crew/models/record";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { readEdit, readReport, reportDetails, type ReportVersion } from "./maintenance";

type Target = { id: string; revision: string } | { requestKey: string };

export async function reportMaintenance(target: Target, form: FormData) {
  const editing = "revision" in target;
  const denied = editing ? "This entry is no longer editable. Reload to check its status and your access." : "You cannot report on this aircraft. Reload to check your assignments.";
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return { error: denied };
  const input = editing ? readEdit(form) : readReport(form, new Date().toISOString().slice(0, 10));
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
  const { data, error } = editing
    ? await session.client.rpc("edit_maintenance_report", {
        ...input.values, report_id: target.id, expected_version: target.revision, uploads,
      })
    : await session.client.rpc("submit_maintenance_report", {
        ...input.values, request_key: target.requestKey, uploads,
      });
  if (error?.code === "40001") return { error: "This entry changed. Reload and review the latest version before editing." };
  if (error?.code === "J1201") return { error: "Change at least one report field or attachment before saving." };
  if (editing && error?.code === "22023") return { error: "Check the ATA selection, report details and attachments." };
  if (error?.code === "42501") return { error: denied };
  if (error?.code === "22023") return { error: "Check the ATA selection and report details. If you already submitted, reload the list before changing the report." };
  if (error?.code === "23514") return { error: "Check your attachment names, file types and sizes." };
  if (error || !data?.folio) return { error: editing ? "Unable to confirm changes. Reload to check the latest version." : "Unable to confirm this report. Retry without changing the details." };
  revalidatePath("/app/logbooks/maintenance");
  return { id: data.id as string, folio: data.folio as string };
}

export async function reportHistory(id: string) {
  const session = await getScheduleSession();
  if (!session?.access.isAccount) return null;
  const { data, error } = await session.client.rpc("maintenance_report_history", { report_id: id });
  if (error || !Array.isArray(data) || !data.length) return null;
  return data.map((row: ReportVersion) => ({
    version: row.version, date: row.date, editor: row.editor, reason: row.reason,
    detail: row.detail, station: row.station, ...reportDetails(row),
  }));
}
