"use client";

import { Button, FieldError, Form, Label, Modal, TextArea, TextField } from "@heroui/react";
import { Paperclip, Plane } from "lucide-react";
import { useRef, useState, type SyntheticEvent } from "react";
import { acceptedTypes, validateUploads } from "@/features/crew/models/record";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { readReport, type AtaOption, type Readings, type ReportOptions } from "./maintenance";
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
  const options = items.filter((item, i) => items.findIndex(other => names[item.id] === names[other.id]) === i);
  return <FormSelect label={label} options={["none", ...options.map(item => item.id)]}
    optionLabels={{ none: "Not specified", ...names }} value={value || "none"}
    onChange={key => change(key && key !== "none" ? String(key) : "")} />;
}

export function MaintenanceReport({ options, close, saved }: {
  options: ReportOptions; close: () => void; saved: (id: string, folio: string) => void;
}) {
  const [aircraft, setAircraft] = useState(options.fleet.length === 1 ? options.fleet[0].id : "");
  const [chapter, setChapter] = useState("");
  const [section, setSection] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const [requestKey] = useState(() => crypto.randomUUID());
  const today = new Date().toISOString().slice(0, 10);
  const plane = options.fleet.find(p => p.id === aircraft);
  const sections = options.chapters.find(c => c.id === chapter)?.sections ?? [];

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    form.set("plane", aircraft);
    form.set("chapter", chapter);
    form.set("section", section);
    for (const file of files) form.append("attachment", file);
    const input = readReport(form, new Date().toISOString().slice(0, 10));
    if (!input.values) return setError(input.error);
    setPending(true);
    setError("");
    try {
      const result = await reportMaintenance(requestKey, form);
      if (result.id) saved(result.id, result.folio);
      else setError(result.error ?? "Unable to confirm the report.");
    } catch {
      setError("Unable to confirm this report. Retry without changing the details.");
    } finally {
      setPending(false);
    }
  }

  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-2xl">
        <Modal.Header>
          <Modal.Heading>Add new entry</Modal.Heading>
          <p className="text-sm text-muted">Reported by {options.reporter} · The folio is assigned when you submit.</p>
        </Modal.Header>
        <Form onSubmit={submit} className="flex min-h-0 flex-col">
          <Modal.Body className="gap-4 text-sm">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <FormSelect label="Aircraft" icon={Plane} isRequired options={options.fleet.map(p => p.id)}
                optionLabels={Object.fromEntries(options.fleet.map(p => [p.id, p.registration + " · " + p.readings.type]))}
                value={aircraft || null} onChange={key => setAircraft(String(key ?? ""))} />
              <RecordDateField label="Write-up date (UTC)" name="date" initial={today} required />
              <div className="sm:col-span-2">
                <FormField key={aircraft} label="Station" name="station" isRequired defaultValue={plane?.station ?? ""}
                  placeholder="Airport or station code" />
                {plane?.station && <p className="mt-1 text-xs text-muted">Check the suggested station against the actual location.</p>}
              </div>
            </div>
            {plane && <section className="grid gap-2">
              <h3 className="font-medium">Aircraft readings</h3>
              <AircraftReadings readings={plane.readings} />
              <p className="text-xs text-muted">The latest readings are captured at submission.</p>
            </section>}
            <div className="grid gap-3 border-t border-separator pt-4 sm:grid-cols-2">
              <AtaSelect label="ATA chapter (optional)" items={options.chapters} value={chapter}
                change={id => { setChapter(id); setSection(""); }} />
              {!!sections.length && <AtaSelect key={chapter} label="ATA section (optional)" items={sections}
                value={section} change={setSection} />}
            </div>
            <TextField name="detail" isRequired className="min-w-0">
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
            {files.map((file, index) => <AttachmentRow key={index} files={files} index={index}
              onToggleRemove={() => { setError(""); setFiles(files.filter((_, i) => i !== index)); }} />)}
          </Modal.Body>
          {error && <p role="alert" className="px-6 pt-2 text-sm text-danger">{error}</p>}
          <Modal.Footer className="flex-wrap">
            <p className="mr-auto text-xs text-muted">Aircraft and date cannot be changed after submission.</p>
            <Button type="button" variant="outline" size="sm" isDisabled={pending} onPress={close}>Cancel</Button>
            <Button type="submit" size="sm" isPending={pending} isDisabled={!plane}>Submit</Button>
          </Modal.Footer>
        </Form>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
