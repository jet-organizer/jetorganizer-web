"use client";

import { Button, Checkbox, Form, Modal } from "@heroui/react";
import { Paperclip } from "lucide-react";
import { useState, type SyntheticEvent } from "react";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { AttachmentRow } from "./attachment-row";
import { DocumentDetails } from "./document-details";
import { saveCrewRecord } from "../models/actions";
import {
  acceptedTypes, kinds, licenseTypes, localDate, medicalClasses, readRecord, validateUploads,
  titleOf, type CrewRecord, type Kind, type Member,
} from "../models/record";

export type Dialog = { mode: "new" } | { mode: "view" | "edit" | "delete"; record: CrewRecord };

const labels: Record<string, string> = {
  licenseType: "License type", number: "Number", authority: "Issuing authority", medicalClass: "Medical class",
  birth: "Birth date", nationality: "Nationality", company: "School or company", title: "Training title",
  aircraft: "Aircraft type", grounding: "Grounding",
};

function DocumentFields({ kind, record }: { kind: Kind; record?: CrewRecord }) {
  const [permanent, setPermanent] = useState(record?.expires === null);
  const [today] = useState(localDate);
  const details = record?.details;
  const text = (name: string, label = labels[name]) =>
    <FormField name={name} label={label} isRequired defaultValue={details?.[name]} />;
  return (
    <>
      {kind === "license" && <>
        <FormSelect name="licenseType" label="License type" options={licenseTypes} defaultValue={details?.licenseType} isRequired />
        {text("number", "License or document number")}
        {text("authority")}
        <Checkbox variant="secondary" name="permanent" className="self-center" isSelected={permanent} onChange={setPermanent}>
          <Checkbox.Content className="gap-2 text-sm">
            <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
            No expiration date
          </Checkbox.Content>
        </Checkbox>
      </>}
      {kind === "medical" && <>
        <FormSelect name="medicalClass" label="Medical class" options={medicalClasses} defaultValue={details?.medicalClass} isRequired />
        {text("authority")}
      </>}
      {kind === "passport" && <>
        {text("number", "Passport number")}
        {text("nationality")}
        <RecordDateField name="birth" label="Birth date" initial={details?.birth} required />
      </>}
      {kind === "training" && <>
        {text("company")}
        {text("title")}
        {text("aircraft")}
        <FormSelect name="grounding" label="Grounding" options={["Yes", "No"]} defaultValue={details?.grounding} isRequired />
      </>}
      <RecordDateField name="issued" label={kind === "training" ? "Signoff date" : "Issue date"}
        initial={record?.issued ?? today} required />
      {!permanent && <RecordDateField name="expires" label="Expiration date" initial={record?.expires ?? today} required />}
    </>
  );
}

type Props = { members: Member[]; dialog: Dialog; close: (message?: string) => void };

export function CrewDialog({ members, dialog, close }: Props) {
  const record = dialog.mode === "new" ? undefined : dialog.record;
  const editable = members.filter(member => member.canManage);
  const [memberId, setMemberId] = useState(record?.member ?? (editable.length === 1 ? editable[0].id : ""));
  const member = members.find(item => item.id === memberId);
  const [kind, setKind] = useState<Kind | undefined>(record?.kind ?? member?.kinds[0]);
  const [files, setFiles] = useState<File[]>([]);
  const attachments = [...(record?.files ?? []), ...files];
  const [removed, setRemoved] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  if (dialog.mode === "view") {
    return member ? <DocumentDetails record={dialog.record} member={member} close={close} /> : null;
  }
  const deleting = dialog.mode === "delete";
  const title = deleting ? "Delete document?" : record ? "Edit document" : "Add document";

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !member?.canManage || !kind) return;
    const form = new FormData(event.currentTarget);
    form.set("member", member.id);
    form.set("kind", kind);
    form.set("operation", dialog.mode);
    if (record) {
      form.set("id", record.id);
      form.set("revision", record.revision);
    }
    if (!deleting) {
      const result = readRecord(form);
      if (result.error) return setError(result.error);
      for (const file of files) form.append("files", file);
      for (const id of removed) form.append("removed", id);
    }
    setPending(true);
    setError("");
    try {
      const message = await saveCrewRecord(form);
      if (message) return setError(message);
      close(deleting ? "Document deleted." : "Document saved.");
    } catch {
      setError("Unable to confirm the change. Reload the page before trying again.");
    } finally {
      setPending(false);
    }
  }

  function addFiles(incoming: File[]) {
    const next = [...files, ...incoming];
    const uploadError = validateUploads(next);
    if (uploadError) return setError(uploadError);
    setFiles(next);
    setError("");
  }

  return (
    <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
      <Modal.Container>
        <Modal.Dialog className={`rounded-[13px] border border-border ${deleting ? "sm:max-w-md" : "sm:max-w-xl"}`}>
          <Modal.Header className="gap-1">
            <Modal.Heading>{title}</Modal.Heading>
            {(record || editable.length === 1) && member &&
              <p className="wrap-anywhere text-sm text-muted">{member.name} · {member.organization}</p>}
          </Modal.Header>
          <Form onSubmit={submit} className="modal-form">
            <Modal.Body className="space-y-4 text-foreground">
              {deleting && record ? (
                <p className="wrap-anywhere text-sm">Delete <strong>{titleOf(record)}</strong> and all its attachments?
                  This action cannot be undone.</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {!record && editable.length > 1 && <div className="sm:col-span-2">
                    <FormSelect label="Crew member" options={editable.map(item => item.id)} isRequired
                      optionLabels={Object.fromEntries(editable.map(item => [item.id, item.name + " · " + item.organization]))}
                      value={memberId || null} onChange={value => {
                        const next = editable.find(item => item.id === value);
                        setMemberId(next?.id ?? "");
                        setKind(next?.kinds[0]);
                        setFiles([]);
                        setError("");
                      }} />
                  </div>}
                  {member && kind && <>
                    <div className="sm:col-span-2">
                      {record ? <FormField label="Document type" value={kinds[kind]} isReadOnly /> :
                        <FormSelect label="Document type" options={member.kinds} optionLabels={kinds}
                          value={kind} onChange={value => {
                            if (value) { setKind(value as Kind); setFiles([]); setError(""); }
                          }} isRequired />}
                    </div>
                    <DocumentFields key={member.id + kind} kind={kind} record={record} />
                  </>}
                </div>
              )}
              {!deleting && member && <section className="space-y-2 border-t border-separator pt-3 text-sm">
                <h3 className="font-medium">Attachments</h3>
                {record?.files.map((file, index) => (
                  <AttachmentRow key={file.id} files={attachments} index={index} removed={removed.includes(file.id)}
                    onToggleRemove={() => setRemoved(current => current.includes(file.id)
                      ? current.filter(id => id !== file.id) : [...current, file.id])} />
                ))}
                {files.map((_, i) => (
                  <AttachmentRow key={i} files={attachments} index={(record?.files.length ?? 0) + i}
                    onToggleRemove={() => setFiles(files.filter((_, index) => index !== i))} />
                ))}
                <label className="flex cursor-pointer flex-wrap items-center gap-2 rounded-lg border border-dashed border-border p-3 focus-within:outline-2 focus-within:outline-focus"
                  onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); addFiles([...e.dataTransfer.files]); }}>
                  <Paperclip size={15} /> Choose or drop files
                  <span className="text-xs text-muted">JPG, PNG or PDF · 150 KB each</span>
                  <input className="sr-only" type="file" multiple accept={acceptedTypes.join(",")} onChange={e => {
                    addFiles(Array.from(e.target.files ?? [])); e.target.value = "";
                  }} />
                </label>
              </section>}
              {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            </Modal.Body>
            <Modal.Footer>
              <Button size="sm" type="button" variant="outline" isDisabled={pending} onPress={() => close()}>Cancel</Button>
              <Button size="sm" type="submit" isPending={pending} isDisabled={!member || !kind}
                variant={deleting ? "danger" : "primary"}>{deleting ? "Delete document" : record ? "Save changes" : "Add document"}</Button>
            </Modal.Footer>
          </Form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
