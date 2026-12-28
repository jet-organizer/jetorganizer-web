"use client";

import { Button } from "@heroui/react";
import { Paperclip } from "lucide-react";
import { useRef, useState } from "react";
import { validateUploads, type Attachment } from "@/features/crew/models/record";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { fuelCauses, fuelFigures, upliftUnits, type Logbook, type Values } from "./logbooks";

export type Receipt = File | Attachment;
export type ReceiptProps = { files: Receipt[]; setFiles: (next: Receipt[]) => void };

export function FuelFields({ entry, values, files, setFiles }: ReceiptProps & { entry: Logbook; values: Values }) {
  const { unit, fuel_balance: balance, fuel_limit: limit } = entry;
  const [amount, setAmount] = useState(String(values.uplift_amount ?? values.uplift ?? ""));
  const [source, setSource] = useState(values.uplift_unit ?? unit);
  const [off, setOff] = useState(String(values.fuel_off ?? ""));
  const [on, setOn] = useState(String(values.fuel_on ?? ""));
  const [cause, setCause] = useState(values.fuel_cause);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const number = (value: string) => value === "" ? undefined : Number(value);
  const figures = fuelFigures({
    uplift_amount: number(amount), uplift_unit: source, fuel_off: number(off), fuel_on: number(on),
  }, entry);
  const correction = figures.fuel_correction ?? 0;
  const format = (n?: number) => n == null || !Number.isFinite(n) ? "—" : n.toLocaleString("en-US") + " " + unit;
  return <section className="grid gap-3 border-t border-separator pt-4" aria-labelledby="fuel-heading">
    <h3 id="fuel-heading" className="font-medium">Fuel management</h3>
    <p className="text-muted">Fuel before uplift · {format(balance)}</p>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <FormField name="uplift_amount" label="Fuel uplift" type="number" min={0} step={0.01} value={amount} onChange={setAmount} />
      <FormSelect name="uplift_unit" label="Uplift unit" value={source} onChange={key => setSource(String(key))}
        options={upliftUnits(unit)} optionLabels={{ GL: "US gal", "IMP GL": "Imperial gal", LTS: "Liters" }} />
      <div className="col-span-2 sm:col-span-1">
        <RecordDateField name="uplift_date" label="Uplift date" initial={values.uplift_date} />
      </div>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <FormField name="fuel_off" label={"Fuel off (" + unit + ")"} type="number" min={0} step={0.01} value={off} onChange={setOff} />
      <FormField name="fuel_on" label={"Fuel on (" + unit + ")"} type="number" min={0} step={0.01} value={on} onChange={setOn} />
    </div>
    <dl aria-live="polite" className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-(--sidebar-background) p-3">
      {([["Uplift", figures.uplift], ["Fuel used", figures.fuel_used], ["Correction", figures.fuel_correction]] as const)
        .map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt>
          <dd className="font-medium tabular-nums">{format(value)}</dd></div>)}
    </dl>
    {correction < 0 && <p role="status" className="text-warning">Fuel off exceeds the previous balance plus uplift. Check the readings.</p>}
    {correction > limit && <>
      <p role="status" className="text-warning">Correction exceeds {format(limit)}. Choose a cause before closing.</p>
      <FormSelect name="fuel_cause" label="Correction cause" options={fuelCauses} value={cause ?? null}
        onChange={key => setCause(String(key))} />
      {cause === "Maintenance Engine Run" &&
        <FormField name="engine_run" label={"Estimated maintenance fuel used (" + unit + ")"} type="number"
          min={0} step={0.01} defaultValue={String(values.engine_run ?? "")} />}
    </>}
    <p className="text-muted">Enter the uplift date for any fuel added. Fuel on sets the closing balance.</p>
    <input hidden multiple type="file" ref={picker} accept="image/jpeg,image/png,application/pdf" onChange={event => {
      const next = [...files, ...Array.from(event.target.files ?? [])];
      const message = validateUploads(next.filter((file): file is File => !("id" in file)));
      setError(message ?? "");
      if (!message) setFiles(next);
      event.target.value = "";
    }} />
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" type="button" variant="outline" onPress={() => picker.current?.click()}>
        <Paperclip size={14} aria-hidden />Add fuel receipts
      </Button>
      <span className="text-xs text-muted">JPG, PNG or PDF · 150 KB each</span>
    </div>
    {error && <p role="alert" className="text-danger">{error}</p>}
    {files.map((file, index) => <AttachmentRow key={"id" in file ? file.id : index} files={files} index={index}
      onToggleRemove={() => { setError(""); setFiles(files.filter((_, i) => i !== index)); }} />)}
  </section>;
}
