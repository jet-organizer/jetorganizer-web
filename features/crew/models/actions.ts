"use server";

import { revalidatePath } from "next/cache";
import { getDirectorySession } from "@/features/users/models/access";
import { fileType, readRecord, validateUploads } from "./record";

const denied = "You don’t have permission to change this record.";

export async function saveCrewRecord(form: FormData) {
  const session = await getDirectorySession();
  if (!session || !["admin", "superadmin"].includes(session.actor.level)) return denied;
  const deleting = form.get("operation") === "delete";
  const uploads = [];
  let payload = null;
  if (!deleting) {
    const result = readRecord(form);
    if (!result.data) return result.error;
    payload = result.data;
    const files = form.getAll("files").filter((item): item is File => item instanceof File);
    const uploadError = validateUploads(files);
    if (uploadError) return uploadError;
    for (const value of files) {
      const bytes = Buffer.from(await value.arrayBuffer());
      const mime = fileType(bytes);
      if (!mime || mime !== value.type) return "Choose a JPG, PNG or PDF with a matching file type.";
      uploads.push({ name: value.name, mime, data: bytes.toString("base64") });
    }
  }
  const { error } = await session.client.rpc("write_crew_record", {
    target: form.get("member"), record_id: form.get("id"), expected_revision: form.get("revision"),
    payload, uploads, removed: form.getAll("removed"), deleting,
  });
  if (error?.code === "42501") return denied;
  if (error?.code === "40001") return "This record has changed. Reload it before trying again.";
  if (error) return "Unable to save the record. Check the fields and attachments and try again.";
  revalidatePath("/app/documents");
  return null;
}
