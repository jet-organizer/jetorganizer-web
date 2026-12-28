"use client";

import { Button } from "@heroui/react";
import { Paperclip } from "lucide-react";
import { useRef } from "react";
import { acceptedTypes, validateUploads, type Attachment } from "@/features/crew/models/record";
import { AttachmentRow } from "@/features/crew/views/attachment-row";

export function MaintenanceFiles({ existing = [], removed = [], toggle, files, change, error, disabled }: {
  existing?: Attachment[]; removed?: string[]; toggle?: (id: string) => void;
  files: File[]; change: (files: File[]) => void; error: (message: string) => void; disabled: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const attachments = [...existing, ...files];
  return <>
    <input hidden multiple disabled={disabled} type="file" ref={picker} accept={acceptedTypes.join(",")} onChange={event => {
      const next = [...files, ...Array.from(event.target.files ?? [])];
      const warning = validateUploads(next);
      event.target.value = "";
      error(warning ?? "");
      if (!warning) change(next);
    }} />
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" type="button" variant="outline" isDisabled={disabled} onPress={() => picker.current?.click()}>
        <Paperclip size={14} aria-hidden />Add attachments
      </Button>
      <span className="text-xs text-muted">Private · JPG, PNG or PDF · 150 KB each · 900 KB total</span>
    </div>
    {attachments.map((file, index) => <AttachmentRow key={"id" in file ? file.id : index} files={attachments} index={index}
      removed={"id" in file && removed.includes(file.id)} onToggleRemove={disabled ? undefined : () => {
        error("");
        if ("id" in file) toggle?.(file.id);
        else change(files.filter((_, i) => i !== index - existing.length));
      }} />)}
  </>;
}
