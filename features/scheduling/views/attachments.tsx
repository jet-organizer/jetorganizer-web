"use client";
import { Button } from "@heroui/react";
import { Paperclip } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import type { FileData } from "../models/calendar";

export function Attachments({ files, change }: { files: FileData[]; change?: (files: FileData[]) => void }) {
  const previews = useMemo(
    () =>
      files.map((file) => {
        const [prefix, encoded] = file.data.split(",");
        const type = prefix.slice(5, -7);
        const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
        return new File([bytes], file.name, { type });
      }),
    [files],
  );
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  async function add(list: File[]) {
    if (!change) return;
    setError("");
    try {
      const added = await Promise.all(
        list.map(
          (file) =>
            new Promise<FileData>((resolve, reject) => {
              if (file.size > 150 * 1024 || !["image/png", "image/jpeg", "application/pdf"].includes(file.type))
                return reject();
              const reader = new FileReader();
              reader.onload = () => resolve({ name: file.name, data: String(reader.result) });
              reader.onerror = reject;
              reader.readAsDataURL(file);
            }),
        ),
      );
      change([...files, ...added]);
    } catch {
      setError("Choose PDF, JPG or PNG files up to 150 KB each.");
    }
  }
  return (
    <div className="grid gap-1">
      {change && (
        <>
          <input
            hidden
            ref={input}
            type="file"
            multiple
            accept="application/pdf,image/jpeg,image/png"
            onChange={(e) => {
              void add(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onPress={() => input.current?.click()}>
              <Paperclip size={14} />
              Attach files
            </Button>
            <span className="text-xs text-muted">PDF, JPG or PNG up to 150 KB each</span>
          </div>
        </>
      )}
      {previews.map((_, i) => (
        <AttachmentRow
          key={i}
          files={previews}
          index={i}
          onToggleRemove={change ? () => change(files.filter((_, j) => j !== i)) : undefined}
        />
      ))}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
