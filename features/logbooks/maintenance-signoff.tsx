"use client";

import { Button, Checkbox, FieldError, Form, Label, Modal, Radio, RadioGroup, TextArea, TextField } from "@heroui/react";
import { useEffect, useState, type SyntheticEvent } from "react";
import { FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { formatRecordDate } from "@/shared/ui/record-table";
import { validateSignature, type Point } from "./corrections";
import type { Discrepancy } from "./maintenance";
import { DeferralSummary } from "./deferral-summary";
import { InspectionType } from "./maintenance-release";
import { MaintenanceFiles } from "./maintenance-files";
import { PartsEditor, type DraftPart } from "./maintenance-parts";
import { readParts } from "./parts";
import { validateUploads } from "@/features/crew/models/record";
import { SignaturePad } from "./signature-pad";
import { readSignoff, signoffChoices, signoffLabels, type SignoffOptions } from "./signoff";
import { signMaintenance, signoffOptions } from "./signoff-action";

type Props = { entry: Discrepancy; close: () => void; saved: (message: string, next?: { work: string; inspection: string }) => void };

export function MaintenanceSignoff({ entry, close, saved }: Props) {
  const [options, setOptions] = useState<SignoffOptions | null>();
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let active = true;
    signoffOptions(entry.id).catch(() => null).then(data => {
      if (active) setOptions(data?.versions[0] === entry.revision && !!data?.deferral === entry.canResolveDmi ? data : null);
    });
    return () => { active = false; };
  }, [entry.id, entry.revision, entry.canResolveDmi]);

  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-2xl">
        <Modal.Header className="gap-1">
          <Modal.Heading>{entry.canResolveDmi ? "Resolve DMI" : "Signoff"} · {entry.folio}</Modal.Heading>
          <p className="text-sm text-muted wrap-anywhere">
            {entry.registration} · {formatRecordDate(entry.date)} · {entry.station}{entry.ata && " · ATA " + entry.ata}
          </p>
        </Modal.Header>
        {options?.choices.length
          ? <SignoffForm entry={entry} options={options} close={close} saved={saved} pending={pending} setPending={setPending} />
          : <>
            <Modal.Body>
              <p role="status" className="text-sm">{options === undefined ? "Loading signoff…"
                : options === null ? "Signoff unavailable. Reload to check the entry and your assignment."
                : "Your account has not enabled signoff for this entry."}</p>
            </Modal.Body>
            <Modal.Footer><Button variant="outline" size="sm" onPress={close}>Close</Button></Modal.Footer>
          </>}
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}

function SignoffForm({ entry, options, close, saved, pending, setPending }: Props & {
  options: SignoffOptions; pending: boolean; setPending: (value: boolean) => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const actions = [...new Set(options.choices.map(choice => choice.operation))];
  const [operation, setOperation] = useState<string>(actions.length === 1 ? actions[0] : "");
  const [date, setDate] = useState(options.returned?.date ?? today);
  const [requested, setRequested] = useState(false);
  const [inspector, setInspector] = useState("");
  const required = !!options.returned || !!options.required?.some(key => key === operation);
  const inspection = required || requested;
  const inspectors = options.inspectors?.filter(person => person.operation === operation) ?? [];
  const [license, setLicense] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [strokes, setStrokes] = useState<Point[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [parts, setParts] = useState<DraftPart[]>(() => (options.returned?.parts ?? []).map((initial, index) =>
    ({ key: String(index), initial, files: [] })));
  const [error, setError] = useState("");
  const [release, setRelease] = useState(false);
  const [inspectionType, setInspectionType] = useState("");
  const choices = signoffChoices(options, operation, date);
  const selected = choices.length === 1 ? choices[0] : choices.find(choice => choice.id === license);
  const watching = operation === "watch";
  const canContinue = entry.releaseAuthorized && !!operation && !watching && !inspection &&
    !(options.deferral && entry.mwi);
  const continueToRelease = canContinue && release;
  const outcome = options.deferral
    ? inspection ? "DMI stays active until approval." : entry.mwi ? "MWI stays active. No release." : "Resolves the DMI without a release."
    : inspection ? "The entry stays open until review." : watching ? "The entry stays open with MWI." : "Closes the entry without an airworthiness release.";

  function invalidate() {
    setStrokes([]);
    setError("");
    setConfirmed(false);
  }

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (continueToRelease && !inspectionType.trim()) return setError("Enter the type of inspection.");
    const form = new FormData(event.currentTarget);
    form.set("operation", options.deferral ? "resolve_dmi" : operation);
    form.set("license", selected?.id ?? "");
    form.set("licenseRevision", selected?.revision ?? "");
    form.set("singleSignature", !inspection && confirmed ? "yes" : "");
    if (inspection) {
      form.set("inspection", "yes");
      form.set("inspector", inspector);
    }
    for (const file of files) form.append("attachment", file);
    const records = readParts(form, String(form.get("operation")));
    if (!records.parts) return setError(records.error);
    if (records.parts.length !== parts.length) return setError("Review the parts record before signing.");
    const uploadError = validateUploads([...files, ...parts.flatMap(part => part.files)]);
    if (uploadError) return setError(uploadError);
    parts.forEach((part, index) => {
      for (const file of part.files) form.append("partFile." + index, file);
    });
    const input = readSignoff(form, today, options.deferral);
    if (!input.values) return setError(input.error);
    if (input.values.executed_on < options.earliest) {
      return setError("Execution date must be on or after " + formatRecordDate(options.earliest) + ".");
    }
    const warning = validateSignature(strokes);
    if (warning) return setError(warning);
    setPending(true);
    setError("");
    try {
      const result = await signMaintenance(entry.id, options.versions, strokes, form);
      if (typeof result === "string") setError(result);
      else if (continueToRelease) saved("Work signed. Release requires a separate signature.",
        { work: result.work, inspection: inspectionType.trim() });
      else if (options.deferral) saved(inspection ? "Inspection requested. DMI remains active." : "DMI resolved.");
      else saved(inspection ? "Inspection requested." : watching ? "Watch item signed." : operation === "resolve_watch" ? "Watch resolved. Entry closed." : "Entry closed.");
    } catch {
      setError("Unable to confirm signoff. Reload to check the entry.");
    } finally {
      setPending(false);
    }
  }

  return <Form className="modal-form" onSubmit={submit}>
    <Modal.Body className="space-y-4 text-sm wrap-anywhere">
      <section className="grid gap-1">
        <h3 className="text-xs text-muted">Discrepancy</h3>
        <p className="whitespace-pre-wrap">{entry.detail}</p>
      </section>
      {options.deferral && <DeferralSummary item={options.deferral} />}
      {options.watches.length > 0 && <section className="grid gap-2">
        <h3 className="font-medium">Watch history</h3>
        {options.watches.map(item => <div key={item.id} className="rounded-[9px] border border-border p-3">
          <p className="text-xs text-muted">{item.actor}{item.date && " · " + formatRecordDate(item.date)}</p>
          <p className="whitespace-pre-wrap">{item.detail}</p>
        </div>)}
      </section>}
      {options.returned && <section className="grid gap-1 rounded-[9px] border border-border p-3">
        <h3 className="font-medium">Returned for revision</h3>
        <p className="whitespace-pre-wrap">{options.returned.reason}</p>
        <p className="text-xs text-muted">Attach any supporting files again and sign the revised work.</p>
      </section>}
      {!options.deferral && <RadioGroup aria-label="Action" value={operation} isRequired isDisabled={pending}
        className="border-t border-separator pt-4"
        onChange={value => { invalidate(); setRelease(false); setOperation(value); setLicense(""); setInspector(""); setRequested(false); }}>
        <Label className="font-medium">Action</Label>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {actions.map(key => <Radio key={key} value={key}>
            <Radio.Content><Radio.Control><Radio.Indicator /></Radio.Control>{signoffLabels[key]}</Radio.Content>
          </Radio>)}
        </div>
        <FieldError />
      </RadioGroup>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <RecordDateField name="date" label={options.deferral ? "Resolution date (UTC)" : "Execution date (UTC)"} initial={options.returned?.date ?? today} required
          onChange={value => { invalidate(); setDate(value); setLicense(""); }} />
        <div>
          <h3 className="font-medium">Technician</h3>
          <p className="mt-2">{options.technician}</p>
        </div>
      </div>
      <TextField name="detail" defaultValue={options.returned?.detail} isRequired isReadOnly={pending} onChange={invalidate}>
        <Label className="font-medium">{watching ? "Watch item description" : operation ? "Corrective action details" : "Work details"}</Label>
        <TextArea fullWidth rows={3} maxLength={12000} className="rounded-field border border-border bg-field shadow-none" />
        <FieldError />
      </TextField>
      <MaintenanceFiles files={files} disabled={pending} change={items => { invalidate(); setFiles(items); }} error={setError} />
      {operation && (!watching || parts.length > 0) && <PartsEditor rows={parts} disabled={pending} canAdd={!watching}
        today={today} error={setError} change={rows => { invalidate(); setParts(rows); }} />}
      {watching && parts.length > 0 && <p role="alert" className="text-danger">Remove parts or select corrective work to continue.</p>}
      {operation && <section className="grid gap-3 border-t border-separator pt-4">
        {choices.length ? <FormSelect label="License" isRequired options={choices.map(choice => choice.id!)}
          value={selected?.id ?? null} optionLabels={Object.fromEntries(choices.map(choice =>
            [choice.id, [choice.type, choice.number, choice.authority].join(" · ")]))}
          onChange={value => { invalidate(); setLicense(String(value ?? "")); }} />
          : <p role="status" className="text-danger">No eligible license for this action and date. Check Crew documents.</p>}
        {options.inspectors && !required && <Checkbox variant="secondary" isSelected={requested} isDisabled={pending}
          onChange={value => { invalidate(); setRelease(false); setRequested(value); setInspector(""); }}>
          <Checkbox.Content className="gap-2.5 text-sm">
            <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
            Inspector required
          </Checkbox.Content>
        </Checkbox>}
        {inspection ? <>
          {required && <p className="font-medium">Inspector required</p>}
          {inspectors.length ? <FormSelect label="Assigned inspector" isRequired isDisabled={pending}
            options={inspectors.map(person => person.id)} value={inspector || null}
            optionLabels={Object.fromEntries(inspectors.map(person => [person.id, person.name]))}
            onChange={value => { invalidate(); setInspector(String(value ?? "")); }} />
            : <p role="status" className="text-danger">No eligible inspector. Check aircraft assignments and inspector licenses.</p>}
        </> : <Checkbox variant="secondary" isSelected={confirmed} isDisabled={pending} isRequired
          onChange={checked => { setStrokes([]); setError(""); setConfirmed(checked); }}>
          <Checkbox.Content className="gap-2.5 text-sm">
            <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
            I confirm this work does not require a second signature.
          </Checkbox.Content>
        </Checkbox>}
        {canContinue && <>
          <RadioGroup aria-label="Airworthiness release" orientation="horizontal" value={release ? "yes" : "no"}
            isDisabled={pending} onChange={value => { invalidate(); setRelease(value === "yes"); }}>
            <Label>Airworthiness release</Label>
            {["No", "Yes"].map(label => <Radio key={label} value={label.toLowerCase()}>
              <Radio.Content><Radio.Control><Radio.Indicator /></Radio.Control>{label}</Radio.Content>
            </Radio>)}
          </RadioGroup>
          {release && <InspectionType initial={inspectionType} disabled={pending}
            change={value => { invalidate(); setInspectionType(value); }} />}
        </>}
        <SignaturePad points={strokes} change={points => { setStrokes(points); setError(""); }} disabled={pending} />
      </section>}
    </Modal.Body>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <Modal.Footer className="flex-wrap">
      {operation && <p className="mr-auto text-xs text-muted">{continueToRelease ? "Release requires a separate signature." : outcome}</p>}
      <Button type="button" size="sm" variant="outline" isDisabled={pending} onPress={close}>Cancel</Button>
      <Button type="submit" size="sm" isDisabled={!selected || (watching && parts.length > 0) || (inspection ? !inspector : !confirmed)} isPending={pending}>
        {continueToRelease ? "Sign and continue" : inspection ? "Sign and request inspection" : options.deferral ? "Sign and resolve" : "Sign and submit"}
      </Button>
    </Modal.Footer>
  </Form>;
}
