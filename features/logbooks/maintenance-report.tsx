"use client";

import { Button, FieldError, Form, Label, Modal, TextArea, TextField } from "@heroui/react";
import { Paperclip, Plane } from "lucide-react";
import { useRef, useState, type SyntheticEvent } from "react";
import { acceptedTypes, validateUploads } from "@/features/crew/models/record";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { formatRecordDate } from "@/shared/ui/record-table";
import { readEdit, readReport, type Discrepancy, type AtaOption, type Readings, type ReportOptions } from "./maintenance";
import { reportMaintenance } from "./report-action";

const number = (value: number | null) => value == null ? "—" : value.toLocaleString("en-US");
const hours = (seconds: number | null) => seconds == null ? "—" :
  Math.floor(seconds / 3600) + ":" + String(Math.floor(seconds / 60) % 60).padStart(2, "0");

export function AircraftReadings({ readings: r }: { readings: Readings }) {
  const rows = [
    ["Airframe (h:mm)", hours(r.airframe)], ["Landings", number(r.landings)],
    ...r.engines.flatMap(engine => [
      [`Engine ${engine.position} (h:mm)`, hours(engine.seconds)], [`Engine ${engine.position} cycles`, number(engine.cycles)],
    ]),
    ...(r.apu ? [["APU (h:mm)", hours(r.apu.seconds)], ["APU cycles", number(r.apu.cycles)]] : []),
    [`Fuel (${r.unit})`, number(r.fuel)],
  ];
  return <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-[9px] border border-border bg-(--sidebar-background) p-3">
    {rows.map(([label, value]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>)}
  </dl>;
}

function AtaSelect({ label, items, value, change }: {
  label: string; items: AtaOption[]; value: string; change: (id: string) => void;
}) {
  const names = Object.fromEntries(items.map(item => [item.id, item.code + " · " + item.name]));
  // Bubble exposes two identical 00 General choices for each 72 variant.
  const options = items.filter((item, i) => item.id === value ||
    (names[item.id] !== names[value] && items.findIndex(other => names[item.id] === names[other.id]) === i));
  if (value && !names[value]) {
    names[value] = value + " · As reported";
    options.unshift({ id: value, code: value, name: "As reported" });
  }
  return <FormSelect label={label} options={["none", ...options.map(item => item.id)]}
    optionLabels={{ none: "Not specified", ...names }} value={value || "none"}
    onChange={key => change(key && key !== "none" ? String(key) : "")} />;
}

export function MaintenanceReport({ options, entry, close, saved }: {
  entry?: Discrepancy;
  options: ReportOptions; close: () => void; saved: (id: string, folio: string) => void;
}) {
  const [aircraft, setAircraft] = useState(options.fleet.length === 1 ? options.fleet[0].id : "");
  const [chapter, setChapter] = useState(entry?.chapter ?? "");
  const [section, setSection] = useState(entry?.section ?? "");
  const [removed, setRemoved] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const [requestKey] = useState(() => crypto.randomUUID());
  const today = new Date().toISOString().slice(0, 10);
  const plane = options.fleet.find(p => p.id === aircraft);
  const readings = entry ? entry.readings : plane?.readings;
  const attachments = [...(entry?.files ?? []), ...files];
  const sections = options.chapters.find(c => c.id === chapter)?.sections ?? [];

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    if (!entry) form.set("plane", aircraft);
    for (const id of removed) form.append("remove", id);
    form.set("chapter", chapter);
    form.set("section", section);
    for (const file of files) form.append("attachment", file);
    const input = entry ? readEdit(form) : readReport(form, new Date().toISOString().slice(0, 10));
    if (!input.values) return setError(input.error);
    const target = entry?.revision ? { id: entry.id, revision: entry.revision } : { requestKey };
    if (entry && !entry.revision) return setError("Reload to get the latest version.");
    const size = attachments.reduce((sum, f) => sum + ("id" in f && removed.includes(f.id) ? 0 : f.size), 0);
    if (size > 900 * 1024) return setError("Keep up to 900 KB of attachments per version.");
    setPending(true);
    setError("");
    try {
      const result = await reportMaintenance(target, form);
      if (result.id) saved(result.id, result.folio);
      else setError(result.error ?? "Unable to confirm the report.");
    } catch {
      setError(entry ? "Unable to confirm changes. Reload to check the latest version." : "Unable to confirm this report. Retry without changing the details.");
    } finally {
      setPending(false);
    }
  }

  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-2xl">
        <Modal.Header className="gap-1">
          <Modal.Heading className="wrap-anywhere">{entry ? "Edit entry · " + entry.folio : "Add new entry"}</Modal.Heading>
          <p className="text-sm text-muted wrap-anywhere">Reported by {entry?.reporter ?? options.reporter}</p>
        </Modal.Header>
        <Form onSubmit={submit} className="modal-form">
          <Modal.Body className="space-y-4 text-sm text-foreground">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              {entry ? <>
                <FormField label="Aircraft" value={entry.registration + " · " + entry.type} isReadOnly />
                <FormField label="Write-up date (UTC)" value={formatRecordDate(entry.date)} isReadOnly />
              </> : <>
                <FormSelect label="Aircraft" icon={Plane} isRequired options={options.fleet.map(p => p.id)}
                  optionLabels={Object.fromEntries(options.fleet.map(p => [p.id, p.registration + " · " + p.readings.type]))}
                  value={aircraft || null} onChange={key => setAircraft(String(key ?? ""))} />
                <RecordDateField label="Write-up date (UTC)" name="date" initial={today} required />
              </>}
              <div className="sm:col-span-2">
                <FormField key={aircraft} label="Station" name="station" isRequired defaultValue={entry?.station ?? plane?.station ?? ""}
                  placeholder="Airport or station code" />
              </div>
            </div>
            {readings?.engines && <section className="grid gap-2">
              <h3 className="font-medium">{entry ? "Readings at submission" : "Current aircraft readings"}</h3>
              <AircraftReadings readings={readings} />
            </section>}
            <div className="grid gap-3 border-t border-separator pt-4 sm:grid-cols-2">
              <AtaSelect label="ATA chapter (optional)" items={options.chapters} value={chapter}
                change={id => { setChapter(id); setSection(""); }} />
              {(!!sections.length || !!section) && <AtaSelect key={chapter} label="ATA section (optional)" items={sections}
                value={section} change={setSection} />}
            </div>
            <TextField name="detail" defaultValue={entry?.detail} isRequired className="min-w-0">
              <Label className="font-medium">Discrepancy</Label>
              <TextArea fullWidth rows={3} maxLength={12000} className="rounded-field border border-border bg-field shadow-none"
                placeholder="Describe what you observed and when it occurred." />
              <FieldError />
            </TextField>
            <input hidden multiple type="file" ref={picker} accept={acceptedTypes.join(",")} onChange={event => {
              const next = [...files, ...Array.from(event.target.files ?? [])];
              const warning = validateUploads(next);
              event.target.value = "";
              setError(warning ?? "");
              if (!warning) setFiles(next);
            }} />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" type="button" variant="outline" onPress={() => picker.current?.click()}>
                <Paperclip size={14} aria-hidden />Add attachments
              </Button>
              <span className="text-xs text-muted">Private · JPG, PNG or PDF · 150 KB each · 900 KB total</span>
            </div>
            {attachments.map((file, index) => <AttachmentRow key={"id" in file ? file.id : index} files={attachments} index={index}
              removed={"id" in file && removed.includes(file.id)} onToggleRemove={() => {
                setError("");
                if ("id" in file) {
                  setRemoved(ids => ids.includes(file.id) ? ids.filter(id => id !== file.id) : [...ids, file.id]);
                } else setFiles(files.filter((_, i) => i !== index - (entry?.files.length ?? 0)));
              }} />)}
            {entry && <TextField name="reason" isRequired className="min-w-0 border-t border-separator pt-4">
              <Label className="font-medium">Reason for change</Label>
              <TextArea fullWidth rows={2} maxLength={2000} className="rounded-field border border-border bg-field shadow-none" />
              <FieldError />
            </TextField>}
          </Modal.Body>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Modal.Footer>
            {!entry && <p className="mr-auto text-xs text-muted">Aircraft and date are locked after submission.</p>}
            <Button type="button" variant="outline" size="sm" isDisabled={pending} onPress={close}>Cancel</Button>
            <Button type="submit" size="sm" isPending={pending} isDisabled={!entry && !plane}>{entry ? "Save changes" : "Submit"}</Button>
          </Modal.Footer>
        </Form>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
