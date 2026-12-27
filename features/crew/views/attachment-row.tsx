"use client";

import { Button } from "@heroui/react";
import { Download, Eye, File, FileImage, FileText } from "lucide-react";
import { useState } from "react";
import type { Attachment } from "../models/record";
import { loadAttachment, saveAttachment } from "./attachment-file";
import { AttachmentPreview } from "./attachment-preview";

type Props = {
  files: (Attachment | File)[];
  index: number;
  removed?: boolean;
  onToggleRemove?: () => void;
};

export function AttachmentRow({ files, index, removed, onToggleRemove }: Props) {
  const file = files[index];
  const [viewing, setViewing] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const extension = file.name.split(".").pop()?.toUpperCase();
  const image = extension === "JPEG" || extension === "JPG" || extension === "PNG";
  const Icon = image ? FileImage : extension === "PDF" ? FileText : File;
  const type = image || extension === "PDF" ? extension : "File";

  async function download() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      saveAttachment(file.name, await loadAttachment(file));
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="@container rounded-[10px] border border-border bg-surface p-3">
      <div className={`flex flex-col gap-3 ${onToggleRemove ? "" : "@md:flex-row @md:items-center"}`}>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-secondary text-foreground">
            <Icon aria-hidden size={19} strokeWidth={1.65} />
          </span>
          <div className="min-w-0">
            <p className={`text-[13.5px] leading-5 font-medium wrap-anywhere text-foreground ${removed ? "line-through" : ""}`}>{file.name}</p>
            <p className="mt-0.5 text-xs text-muted">{type} · {Math.ceil(file.size / 1024)} KB{removed && " · Marked for removal"}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" type="button" variant="primary" className="flex-1 gap-2 rounded-lg @sm:flex-none"
            aria-label={`Preview ${file.name}`} onPress={() => setViewing(true)}>
            <Eye aria-hidden size={15} />Preview
          </Button>
          {"id" in file && <Button size="sm" type="button" variant="outline"
            className="flex-1 gap-2 rounded-lg @sm:flex-none" aria-label={`Download ${file.name}`}
            isPending={pending} onPress={download}>
            <Download aria-hidden size={15} />Download
          </Button>}
          {onToggleRemove && (
            <Button size="sm" type="button" variant="ghost" className="rounded-lg" onPress={onToggleRemove}
              aria-label={`${removed ? "Undo removal of" : "Remove"} ${file.name}`}>
              {removed ? "Undo" : "Remove"}
            </Button>
          )}
        </div>
      </div>
      {viewing && <AttachmentPreview files={files} initialIndex={index} close={() => setViewing(false)} />}
      {failed && <p role="alert" className="mt-2 text-xs text-danger">Download failed. Try again or reload the document.</p>}
    </div>
  );
}
