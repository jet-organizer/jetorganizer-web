"use client";

import { Button, FieldError, Input, Label, TextField } from "@heroui/react";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { formatRecordDate } from "@/shared/ui/record-table";
import { MaintenanceFiles } from "./maintenance-files";
import { partFields, type PartRecord, type WorkAttachment } from "./parts";

export type DraftPart = { key: string; initial: PartRecord; files: File[] };

export function PartsEditor({ rows, change, disabled, error, today, canAdd }: {
  rows: DraftPart[]; change: (items: DraftPart[]) => void; disabled: boolean;
  error: (message: string) => void; today: string; canAdd: boolean;
}) {
  const [removing, setRemoving] = useState<string>();
  return <section aria-label="Parts record" className="grid gap-3 border-t border-separator pt-4">
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-medium">Parts record</h3>
      {canAdd && <Button type="button" size="sm" variant="outline" isDisabled={disabled} onPress={() => change([...rows, {
        key: crypto.randomUUID(), files: [],
        initial: { partOff: "", serialOff: "", partOn: "", serialOn: "", tool: "No", due: today },
      }])}><Plus size={14} aria-hidden />Add part</Button>}
    </div>
    {rows.map(({ key, initial, files }, index) => <fieldset key={key} disabled={disabled}
      className="grid min-w-0 gap-3 rounded-[9px] border border-border p-3" aria-label={`Part ${index + 1}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">Part {index + 1}</span>
        {removing === key ? <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" type="button" onPress={() => setRemoving(undefined)}>Keep</Button>
          <Button size="sm" variant="danger" type="button" onPress={() => {
            setRemoving(undefined);
            change(rows.filter(row => row.key !== key));
          }}>Remove part</Button>
        </div> : <Button size="sm" type="button" variant="ghost" isIconOnly
          aria-label={`Remove part ${index + 1}`} onPress={() => setRemoving(key)}><Trash2 size={15} /></Button>}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {partFields.map(([name, label]) => <TextField key={name} name={name} isRequired={name !== "tool"}
          defaultValue={initial[name]} maxLength={120} onChange={() => change(rows)} className="min-w-0">
          <Label className="font-medium">{label}</Label>
          <Input fullWidth className="rounded-field border border-border bg-field shadow-none" />
          <FieldError />
        </TextField>)}
        <RecordDateField name="partDue" label="Calibration due date" required initial={initial.due} onChange={() => change(rows)} />
      </div>
      <MaintenanceFiles files={files} disabled={disabled} error={error}
        change={next => change(rows.map(row => row.key === key ? { ...row, files: next } : row))} />
    </fieldset>)}
  </section>;
}

export function WorkEvidence({ parts = [], attachments = [] }: { parts?: PartRecord[]; attachments?: WorkAttachment[] }) {
  function filesFor(partIndex?: number) {
    const files = attachments.filter(file => (file.partIndex ?? undefined) === partIndex)
      .map(file => ({ ...file, source: "maintenance" as const }));
    return files.map((file, index) => <AttachmentRow key={file.id} files={files} index={index} />);
  }
  return <>
    {filesFor()}
    {parts.map((part, index) => <section key={index} className="grid gap-2 border-t border-separator pt-3">
      <h5 className="font-medium">Part {index + 1}</h5>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {partFields.map(([key, label]) => <div key={key}>
          <dt className="text-xs text-muted">{label}</dt><dd>{part[key] || "—"}</dd>
        </div>)}
        <div><dt className="text-xs text-muted">Calibration due date</dt><dd>{formatRecordDate(part.due)}</dd></div>
      </dl>
      {filesFor(index)}
    </section>)}
  </>;
}
