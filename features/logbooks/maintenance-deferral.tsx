"use client";

import { Button, Checkbox, FieldError, Form, Label, Modal, Radio, RadioGroup, TextArea, TextField } from "@heroui/react";
import { useEffect, useState, type SyntheticEvent } from "react";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { formatRecordDate } from "@/shared/ui/record-table";
import { validateSignature, type Point } from "./corrections";
import { categories, deferralDeadline, readDeferral, type DeferralOptions } from "./deferral";
import { deferralOptions, signDeferral } from "./deferral-action";
import type { Discrepancy } from "./maintenance";
import { MaintenanceFiles } from "./maintenance-files";
import { SignaturePad } from "./signature-pad";

type Props = { entry: Discrepancy; close: () => void; saved: () => void };

export function MaintenanceDeferral({ entry, close, saved }: Props) {
  const [options, setOptions] = useState<DeferralOptions | null>();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let active = true;
    deferralOptions(entry.id).catch(() => null).then(data => {
      if (active) setOptions(data?.versions[0] === entry.revision ? data : null);
    });
    return () => { active = false; };
  }, [entry.id, entry.revision]);

  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-2xl">
        <Modal.Header className="gap-1">
          <Modal.Heading>FC Deferral · {entry.folio}</Modal.Heading>
          <p className="text-sm text-muted wrap-anywhere">{entry.registration} · {formatRecordDate(entry.date)} · {entry.station}
            {entry.ata && " · ATA " + entry.ata}</p>
        </Modal.Header>
        {options?.licenses.length
          ? <DeferralForm entry={entry} options={options} close={close} saved={saved} pending={pending} setPending={setPending} />
          : <>
            <Modal.Body>
              <p role="status" className="text-sm">{options === undefined ? "Loading deferral…"
                : options === null ? "Deferral unavailable. Reload to check the entry and your assignment."
                : "A current Private, Commercial or ATP license is required."}</p>
            </Modal.Body>
            <Modal.Footer><Button variant="outline" size="sm" onPress={close}>Close</Button></Modal.Footer>
          </>}
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}

function DeferralForm({ entry, close, saved, options, pending, setPending }: Props & {
  options: DeferralOptions; pending: boolean; setPending: (value: boolean) => void;
}) {
  const [category, setCategory] = useState("");
  const [manual, setManual] = useState("");
  const [guidance, setGuidance] = useState("");
  const [advisorId, setAdvisorId] = useState("");
  const [licenseId, setLicenseId] = useState(options.licenses.length === 1 ? options.licenses[0].record : "");
  const [files, setFiles] = useState<File[]>([]);
  const [strokes, setStrokes] = useState<Point[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const deadline = deferralDeadline(entry.date, category, manual);
  const today = new Date().toISOString().slice(0, 10);
  const expired = deadline && deadline.due < today;
  const advisor = options.advisors.find(a => a.credential.record === advisorId);
  const license = options.licenses.find(c => c.record === licenseId);

  function invalidate() {
    setStrokes([]);
    setError("");
    setConfirmed(false);
  }

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    form.set("category", category);
    form.set("days", manual);
    form.set("due", deadline?.due ?? "");
    form.set("guidance", guidance);
    form.set("advisorLicense", advisor?.credential.record ?? "");
    form.set("advisorRevision", advisor?.credential.revision ?? "");
    form.set("license", licenseId);
    form.set("licenseRevision", license?.revision ?? "");
    form.set("singleSignature", confirmed ? "yes" : "");
    for (const file of files) form.append("attachment", file);
    const input = readDeferral(form, entry.date, today);
    if (!input.values) return setError(input.error);
    const warning = validateSignature(strokes);
    if (warning) return setError(warning);
    setPending(true);
    setError("");
    try {
      const problem = await signDeferral(entry.id, options.versions, strokes, form);
      if (problem) setError(problem);
      else saved();
    } catch {
      setError("Unable to confirm the deferral. Reload to check the entry.");
    } finally {
      setPending(false);
    }
  }

  return <Form className="modal-form" onSubmit={submit}>
    <Modal.Body className="space-y-4 text-sm wrap-anywhere">
      <section className="grid gap-1">
        <h3 className="text-xs text-muted">Discrepancy</h3>
        <p className="whitespace-pre-wrap">{entry.detail}</p>
        {options.watches.map(w => <div key={w.id} className="mt-2 rounded-[9px] border border-border p-3">
          <p className="text-xs text-muted">MWI · {w.actor}</p>
          <p className="whitespace-pre-wrap">{w.detail}</p>
        </div>)}
      </section>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormSelect label="DMI category" options={categories} isRequired isDisabled={pending} value={category || null}
          onChange={v => { invalidate(); setCategory(String(v ?? "")); setManual(""); }} />
        {category === "A"
          ? <FormField label="MEL interval (days)" isRequired type="number" min={1} step={1} value={manual}
              isReadOnly={pending} onChange={v => { invalidate(); setManual(v); }} />
          : <FormField label="Interval (days)" isReadOnly value={deadline ? String(deadline.days) : "—"} />}
        <div className="grid content-start gap-2" aria-live="polite">
          <span className="font-medium">DMI due (UTC)</span>
          <span className={expired ? "text-danger" : ""}>{deadline ? formatRecordDate(deadline.due) : "—"}{expired && " · Expired"}</span>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="mel" label="MEL reference" isRequired isReadOnly={pending} onChange={invalidate} />
        <FormField name="transfer" label="Transfer number" isRequired isReadOnly={pending} onChange={invalidate} />
      </div>
      <TextField name="detail" isRequired isReadOnly={pending} onChange={invalidate}>
        <Label className="font-medium">Reason for deferral</Label>
        <TextArea fullWidth rows={3} maxLength={12000} className="rounded-field border border-border bg-field shadow-none" />
        <FieldError />
      </TextField>
      <MaintenanceFiles files={files} disabled={pending} change={items => { invalidate(); setFiles(items); }} error={setError} />
      <RadioGroup aria-label="Guided by" className="border-t border-separator pt-4" isRequired isDisabled={pending}
        value={guidance} onChange={v => { invalidate(); setGuidance(v); setAdvisorId(""); }}>
        <Label className="font-medium">Guided by</Label>
        <div className="flex gap-6">
          {["Internal", "External"].map(label => <Radio key={label} value={label.toLowerCase()}>
            <Radio.Content><Radio.Control><Radio.Indicator /></Radio.Control>{label}</Radio.Content>
          </Radio>)}
        </div>
        <FieldError />
      </RadioGroup>
      {guidance === "internal" && (options.advisors.length
        ? <FormSelect label="Technician and license" isRequired isDisabled={pending} value={advisorId || null}
            options={options.advisors.map(a => a.credential.record)}
            optionLabels={Object.fromEntries(options.advisors.map(({ name, credential: c }) =>
              [c.record, [name, c.type, c.number].join(" · ")]))}
            onChange={v => { invalidate(); setAdvisorId(String(v ?? "")); }} />
        : <p role="status">No eligible technicians assigned to this aircraft.</p>)}
      {guidance === "external" && <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="First name" name="firstName" isRequired isReadOnly={pending} onChange={invalidate} />
        <FormField label="Last name" name="lastName" isRequired isReadOnly={pending} onChange={invalidate} />
        <FormField label="License number" name="externalLicense" isRequired isReadOnly={pending} onChange={invalidate} />
      </div>}
      <section className="grid gap-4 border-t border-separator pt-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Pilot" isReadOnly value={options.pilot} />
          <FormSelect label="Pilot license" isRequired isDisabled={pending} value={licenseId || null}
            options={options.licenses.map(c => c.record)} optionLabels={Object.fromEntries(options.licenses.map(c =>
              [c.record, [c.type, c.number, c.authority].join(" · ")]))}
            onChange={v => { invalidate(); setLicenseId(String(v ?? "")); }} />
        </div>
        <Checkbox variant="secondary" isSelected={confirmed} isRequired isDisabled={pending}
          onChange={checked => { setStrokes([]); setError(""); setConfirmed(checked); }}>
          <Checkbox.Content className="gap-2.5 text-sm">
            <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
            I confirm this deferral does not require a second signature.
          </Checkbox.Content>
        </Checkbox>
        <SignaturePad points={strokes} change={points => { setStrokes(points); setError(""); }} disabled={pending} />
      </section>
    </Modal.Body>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <Modal.Footer className="flex-wrap">
      <p className="mr-auto text-xs text-muted">Closes the discrepancy. DMI stays active. No release.</p>
      <Button type="button" size="sm" variant="outline" isDisabled={pending} onPress={close}>Cancel</Button>
      <Button type="submit" size="sm" isPending={pending}
        isDisabled={!deadline || !!expired || !license || !confirmed || !guidance || (guidance === "internal" && !advisor)}>
        Sign and defer
      </Button>
    </Modal.Footer>
  </Form>;
}
