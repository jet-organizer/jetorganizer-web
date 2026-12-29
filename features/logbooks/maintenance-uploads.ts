import "server-only";

import { matchesAttachment, validateUploads } from "@/features/crew/models/record";

export async function maintenanceUploads(form: FormData, partCount = 0) {
  const files = form.getAll("attachment");
  const partIndexes = new Map<number, number>();
  for (const [key, file] of form) {
    if (!key.startsWith("partFile.")) continue;
    const partIndex = Number(key.slice("partFile.".length));
    if (!Number.isInteger(partIndex) || partIndex < 0 || partIndex >= partCount || key !== "partFile." + partIndex) {
      return { error: "Check the part for each attachment." };
    }
    partIndexes.set(files.length, partIndex);
    files.push(file);
  }
  if (!files.every(file => file instanceof File)) return { error: "Invalid attachment." };
  const warning = validateUploads(files);
  if (warning) return { error: warning };
  const uploads = [];
  for (const [index, file] of files.entries()) {
    if (!await matchesAttachment(file, file.size)) return { error: "The attachment does not match its file type." };
    uploads.push({ name: file.name, mime: file.type, ...(partIndexes.has(index) && { partIndex: partIndexes.get(index) }),
      data: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }
  return { uploads };
}
