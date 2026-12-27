import { matchesAttachment, type Attachment } from "../models/record";
import { attachmentUrl } from "../models/sample";

export async function loadAttachment(file: Attachment | File, signal?: AbortSignal) {
  let blob: Blob;
  if ("id" in file) {
    const response = await fetch(attachmentUrl(file), { cache: "no-store", redirect: "error", signal });
    if (!response.ok) throw new Error("Attachment unavailable");
    blob = await response.blob();
  } else {
    blob = file;
  }
  if (!await matchesAttachment(blob, file.size)) throw new Error("Invalid attachment");
  return blob;
}

export function saveAttachment(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
