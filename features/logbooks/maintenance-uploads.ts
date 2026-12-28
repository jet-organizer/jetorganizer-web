import "server-only";

import { matchesAttachment, validateUploads } from "@/features/crew/models/record";

export async function maintenanceUploads(form: FormData) {
  const files = form.getAll("attachment");
  if (!files.every(file => file instanceof File)) return { error: "Invalid attachment." };
  const warning = validateUploads(files);
  if (warning) return { error: warning };
  const uploads = [];
  for (const file of files) {
    if (!await matchesAttachment(file, file.size)) return { error: "The attachment does not match its file type." };
    uploads.push({ name: file.name, mime: file.type, data: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }
  return { uploads };
}
