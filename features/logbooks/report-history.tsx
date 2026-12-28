"use client";

import { Button, Disclosure } from "@heroui/react";
import { History } from "lucide-react";
import { useState } from "react";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import { reportHistory } from "./report-action";

type Versions = Awaited<ReturnType<typeof reportHistory>>;

export function ReportHistory({ id, version }: { id: string; version: number }) {
  const [versions, setVersions] = useState<Versions>();
  const [pending, setPending] = useState(false);

  async function load() {
    if (pending || versions) return;
    setPending(true);
    try {
      setVersions(await reportHistory(id));
    } catch {
      setVersions(null);
    } finally {
      setPending(false);
    }
  }

  return <Disclosure className="border-t border-separator pt-3" onExpandedChange={open => { if (open) void load(); }}>
    <Disclosure.Heading>
      <Button slot="trigger" size="sm" variant="ghost" className="w-full justify-start gap-2">
        <History aria-hidden size={15} />Change history
        <span className="ml-auto text-xs text-muted">Version {version}</span>
        <Disclosure.Indicator />
      </Button>
    </Disclosure.Heading>
    <Disclosure.Content>
      <Disclosure.Body className="grid gap-3 pt-2">
        {pending && <p role="status" className="text-muted">Loading history…</p>}
        {!pending && versions === null && <p role="alert">History unavailable. Reopen to retry.</p>}
        {versions && versions[0].version !== version && <p role="status">This report changed. Reload to view the latest entry.</p>}
        {versions?.map((item, index) => {
          const previous = versions[index + 1];
          const ata = [item.ata, item.classification].filter(Boolean).join(" · ");
          const removed = previous?.files.filter(f => !item.files.some(file => file.id === f.id));
          return <section key={item.version} className="grid min-w-0 gap-2 rounded-[9px] border border-border p-3 wrap-anywhere">
            <div>
              <h3 className="font-medium">Version {item.version} · {item.editor}</h3>
              <p className="text-xs text-muted">{new Date(item.date).toLocaleString("en-US", { timeZone: "UTC" })} UTC</p>
            </div>
            {item.reason && <p className="whitespace-pre-wrap"><span className="font-medium">Reason · </span>{item.reason}</p>}
            <p className="text-xs text-muted">{item.station} · {ata ? "ATA " + ata : "No ATA"}</p>
            <p className="whitespace-pre-wrap">{item.detail}</p>
            {!!removed?.length && <p className="text-xs text-muted">Removed · {removed.map(f => f.name).join(", ")}</p>}
            {item.files.map((file, i) => <AttachmentRow key={file.id} files={item.files} index={i} />)}
          </section>;
        })}
      </Disclosure.Body>
    </Disclosure.Content>
  </Disclosure>;
}
