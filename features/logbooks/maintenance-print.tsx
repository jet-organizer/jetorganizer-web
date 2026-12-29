"use client";

import { Button, Dropdown, Modal, Spinner } from "@heroui/react";
import { ChevronDown, History } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PreviewContent } from "@/features/crew/views/attachment-preview";
import type { Discrepancy } from "./maintenance";
import { MaintenanceTracking } from "./maintenance-tracking";
import { maintenancePrintHistory, type PrintRevision } from "./report-action";

const names: Record<string, string> = {
  report: "Discrepancy", watch: "MWI", defer: "FC deferral", corrective: "Corrective action",
  resolve_dmi: "DMI resolution", release: "Airworthiness release", void: "Void",
};

function revisionLabel(item: PrintRevision) {
  const label = names[item.kind] ?? "Entry";
  return "Rev. " + item.number + " · " + label + (item.decision === "original" ? "" : " (amended)");
}

export function MaintenancePrint({ entry, close }: { entry: Discrepancy; close: () => void }) {
  const [history, setHistory] = useState<PrintRevision[]>();
  const [selected, setSelected] = useState<string>();
  const latest = history?.[0];
  const revision = history?.find(v => v.id === selected) ?? latest;
  useEffect(() => {
    let active = true;
    maintenancePrintHistory(entry.id).catch(() => []).then(items => { if (active) setHistory(items); });
    return () => { active = false; };
  }, [entry.id]);
  const file = useMemo(() => {
    if (!revision || !latest) return;
    const query = new URLSearchParams({ revision: revision.id, latest: latest.id });
    return {
      documentUrl: "/app/logbooks/maintenance/document/" + entry.id + "?" + query,
      name: (entry.registration + "-" + entry.folio + "-v" + revision.number).replace(/[^a-z0-9_-]/gi, "_") + ".pdf",
      recheckAccess: true,
    };
  }, [entry, revision, latest]);

  return <Modal.Backdrop isOpen onOpenChange={open => { if (!open) close(); }}>
    <Modal.Container placement="center" scroll="inside" className="p-2 sm:p-6">
      <Modal.Dialog className="h-[90dvh] max-w-[960px] rounded-[13px] border border-border p-0">
        <Modal.CloseTrigger aria-label="Close logbook preview" />
        <Modal.Header className="flex-row flex-wrap items-center gap-2 border-b border-separator py-3 pr-14 pl-4">
          <div className="min-w-0 flex-1">
            <Modal.Heading className="text-sm">Aircraft Technical Logbook · {entry.folio}</Modal.Heading>
            <p className="text-xs text-muted">{entry.registration}
              {revision && " · " + (revision === latest ? "Current" : "Historical copy") + " · Rev. " + revision.number}</p>
          </div>
          {history && history.length > 1 && revision && <Dropdown>
            <Button size="sm" variant="outline" aria-label="Document revisions">
              <History size={15} aria-hidden />Revisions<ChevronDown size={14} aria-hidden />
            </Button>
            <Dropdown.Popover placement="bottom end" className="record-actions-popover">
              <Dropdown.Menu aria-label="Document revisions" selectionMode="single" selectedKeys={[revision.id]}
                onAction={key => setSelected(String(key))}>
                {history.map(item => <Dropdown.Item key={item.id} id={item.id} textValue={revisionLabel(item)}>
                  <div className="grid gap-0.5">
                    <span>{revisionLabel(item)}{item === latest && " · Current"}</span>
                    <span className="text-xs text-muted">{new Date(item.date).toLocaleString("en-US", { timeZone: "UTC" })} UTC</span>
                  </div>
                  <Dropdown.ItemIndicator />
                </Dropdown.Item>)}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>}
        </Modal.Header>
        {file ? <PreviewContent key={file.documentUrl} file={file}
          documentAction={revision && revision === latest ? pdf => <MaintenanceTracking entry={entry}
            revision={revision.id} pdf={pdf} filename={file.name} /> : undefined} /> : <Modal.Body className="grid place-items-center">
          {history ? <p role="alert" className="text-sm">Logbook unavailable. Reopen to check access.</p>
            : <Spinner aria-label="Loading logbook" />}
        </Modal.Body>}
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
