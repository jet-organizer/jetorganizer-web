"use client";

import { Button, FieldError, Form, Input, Label, Modal, TextField } from "@heroui/react";
import { useEffect, useState, type SyntheticEvent } from "react";
import { FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { formatRecordDate } from "@/shared/ui/record-table";
import { validateSignature, type Point } from "./corrections";
import type { Discrepancy } from "./maintenance";
import { readRelease, type ReleaseOptions } from "./release";
import { releaseOptions, signRelease } from "./release-action";
import { SignaturePad } from "./signature-pad";

export type ReleaseTarget = { entry: Discrepancy; work: string; inspection?: string };

export function InspectionType({ initial, disabled, change }: {
  initial?: string; disabled: boolean; change: (value: string) => void;
}) {
  return <TextField name="inspectionType" isRequired isReadOnly={disabled} defaultValue={initial} onChange={change}>
    <Label>Type of inspection</Label>
    <Input fullWidth maxLength={120} className="border border-border bg-field shadow-none" />
    <FieldError />
  </TextField>;
}

export function MaintenanceRelease({ target, close }: { target: ReleaseTarget; close: (saved?: boolean) => void }) {
  const { entry, work, inspection } = target;
  const [context, setContext] = useState<ReleaseOptions | null>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [strokes, setStrokes] = useState<Point[]>([]);
  const [license, setLicense] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const choices = context?.licenses.filter(l => l.issued <= date) ?? [];
  const selected = choices.length === 1 ? choices[0] : choices.find(l => l.id === license);

  useEffect(() => {
    let active = true;
    releaseOptions(entry.id).catch(() => null).then(data => {
      if (active) setContext(data?.work === work && data.versions[0] === entry.revision ? data : null);
    });
    return () => { active = false; };
  }, [entry.id, entry.revision, work]);

  function invalidate() {
    setError("");
    setStrokes([]);
  }

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!context || pending) return;
    const form = new FormData(event.currentTarget);
    form.set("license", selected?.id ?? "");
    form.set("licenseRevision", selected?.revision ?? "");
    const problem = readRelease(form, context, today).error || validateSignature(strokes);
    if (problem) return setError(problem);
    setPending(true);
    try {
      const warning = await signRelease(entry.id, work, context.versions, strokes, form);
      if (warning) setError(warning);
      else close(true);
    } catch {
      setError("Unable to confirm release. Reload to check the entry.");
    } finally {
      setPending(false);
    }
  }

  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-xl">
        <Modal.Header className="gap-1">
          <Modal.Heading>Airworthiness release</Modal.Heading>
          <p className="text-sm text-muted">{entry.folio} · {entry.registration} · Local test only</p>
        </Modal.Header>
        {!context ? <>
          <Modal.Body><p role="status" className="text-sm">{context === undefined ? "Loading signed work…"
            : "Release unavailable. Reload and check the signed work and your authorization."}</p></Modal.Body>
          <Modal.Footer><Button size="sm" variant="outline" onPress={() => close()}>Close</Button></Modal.Footer>
        </> : <Form className="modal-form" onSubmit={submit}>
          <Modal.Body className="grid gap-4 text-sm wrap-anywhere">
            <section className="grid gap-1">
              <h3 className="text-xs text-muted">Corrective action · Version {context.version} · {formatRecordDate(context.workDate)}</h3>
              <p className="whitespace-pre-wrap">{context.detail}</p>
            </section>
            <InspectionType initial={inspection} disabled={pending} change={invalidate} />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField name="station" isRequired isReadOnly={pending} defaultValue={entry.station} onChange={invalidate}>
                <Label>Station</Label>
                <Input fullWidth maxLength={120} className="border border-border bg-field shadow-none" />
                <FieldError />
              </TextField>
              <RecordDateField label="Release date (UTC)" name="date" initial={today} required
                onChange={value => { invalidate(); setDate(value); setLicense(""); }} />
              <div><h3 className="font-medium">Released by</h3><p className="mt-2">{context.signer}</p></div>
              {choices.length ? <FormSelect label="License" isRequired isDisabled={pending}
                options={choices.map(l => l.id)} value={selected?.id ?? null}
                optionLabels={Object.fromEntries(choices.map(l => [l.id, "A&P · " + l.number + " · " + l.authority]))}
                onChange={value => { invalidate(); setLicense(String(value ?? "")); }} />
                : <p role="status" className="text-danger">No eligible A&amp;P license for this date.</p>}
            </div>
            <SignaturePad points={strokes} change={points => { setStrokes(points); setError(""); }} disabled={pending} />
          </Modal.Body>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Modal.Footer>
            <Button type="button" variant="outline" size="sm" isDisabled={pending} onPress={() => close()}>Cancel</Button>
            <Button type="submit" size="sm" isPending={pending} isDisabled={!selected}>Sign and release</Button>
          </Modal.Footer>
        </Form>}
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
