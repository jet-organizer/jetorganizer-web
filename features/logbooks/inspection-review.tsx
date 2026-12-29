"use client";

import { Button, Disclosure, Label, Modal, TextArea, TextField } from "@heroui/react";
import { useEffect, useState, useTransition } from "react";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import { FormSelect } from "@/shared/ui/form-fields";
import { formatRecordDate } from "@/shared/ui/record-table";
import type { Point } from "./corrections";
import { DeferralSummary } from "./deferral-summary";
import { inspectionHistory, reassignInspection, reviewInspection } from "./inspection-action";
import type { Discrepancy } from "./maintenance";
import { SignaturePad } from "./signature-pad";
import { signoffLabels, type Inspection, type InspectionDecision } from "./signoff";

function useInspections(id: string) {
  const [items, setItems] = useState<Inspection[] | null>();
  useEffect(() => {
    let active = true;
    inspectionHistory(id).catch(() => null).then(data => { if (active) setItems(data); });
    return () => { active = false; };
  }, [id]);
  return items;
}

function utc(value: string) {
  return new Date(value).toLocaleString("en-US", { timeZone: "UTC" }) + " UTC";
}

function InspectionDetails({ item }: { item: Inspection }) {
  const files = item.attachments.map(file => ({ ...file, source: "maintenance" as const }));
  return <article className="grid gap-2 rounded-[9px] border border-border p-3 text-sm wrap-anywhere">
    <div>
      <h4 className="font-medium">{item.deferral ? "DMI resolution" : signoffLabels[item.operation]} · {formatRecordDate(item.date)}</h4>
      <p className="text-xs text-muted">{item.technician} · {item.licenseType} · {utc(item.signedAt)}</p>
    </div>
    <p className="whitespace-pre-wrap">{item.detail}</p>
    {files.map((file, index) => <AttachmentRow key={file.id} files={files} index={index} />)}
    {!!item.reassignments?.length && <ol aria-label="Inspector reassignments" className="grid gap-2">
      {item.reassignments.map(change => <li key={change.revision} className="border-t border-separator pt-2">
        <p className="font-medium">{change.from} → {change.to}</p>
        <p className="text-xs text-muted">Reassigned by {change.actor} · {utc(change.at)}</p>
        <p className="mt-1 whitespace-pre-wrap">{change.reason}</p>
      </li>)}
    </ol>}
    <p className="text-xs text-muted">
      {item.decision === "pending" ? "Assigned to" : item.decision === "approved" ? "Approved by" : "Returned by"} {item.inspector}
      {item.decidedAt && " · " + utc(item.decidedAt)}
    </p>
    {item.reason && <p className="whitespace-pre-wrap">Return reason · {item.reason}</p>}
  </article>;
}

export function InspectionHistory({ id }: { id: string }) {
  const items = useInspections(id);
  if (items === undefined) return <p role="status">Loading inspections…</p>;
  if (!items) return <p role="alert">Inspection history unavailable. Reopen to retry.</p>;
  if (!items.length) return null;
  const current = items[0].decision !== "approved" ? items[0] : null;
  const history = current ? items.slice(1) : items;
  return <section className="grid gap-3 border-t border-separator pt-4">
    {current && <InspectionDetails item={current} />}
    {!!history.length && <Disclosure>
      <Disclosure.Heading>
        <Button slot="trigger" size="sm" variant="ghost" className="w-full justify-between">
          Inspection history ({history.length})<Disclosure.Indicator />
        </Button>
      </Disclosure.Heading>
      <Disclosure.Content><Disclosure.Body className="grid gap-3">
        {history.map(item => <InspectionDetails key={item.id} item={item} />)}
      </Disclosure.Body></Disclosure.Content>
    </Disclosure>}
  </section>;
}

type InspectionDialogProps = { entry: Discrepancy; close: (message?: string) => void };

export function ReassignInspector({ entry, close }: InspectionDialogProps) {
  const items = useInspections(entry.id);
  const current = items?.find(item => item.decision === "pending" && item.replacements);
  const choices = current?.replacements ?? [];
  const [inspector, setInspector] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const selected = choices.find(person => person.id === inspector);

  function submit() {
    const revision = current?.assignmentRevision;
    if (!current || revision === undefined || !selected || !reason.trim() || pending) return;
    setError("");
    start(async () => {
      try {
        const problem = await reassignInspection(entry.id, current.id, revision, selected.id, reason);
        if (problem) return setError(problem);
        close(`Inspection reassigned to ${selected.name}.`);
      } catch {
        setError("Unable to confirm the assignment. Reload to check the entry.");
      }
    });
  }

  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
        <Modal.Header className="gap-1">
          <Modal.Heading>Reassign inspector · {entry.folio}</Modal.Heading>
          <p className="text-sm text-muted">{entry.registration}{current && " · " + (current.deferral ? "DMI resolution" : signoffLabels[current.operation])}</p>
        </Modal.Header>
        <Modal.Body className="grid gap-4 text-sm wrap-anywhere">
          {!current ? <p role="status">{items === undefined ? "Loading inspection…" : "Inspection unavailable. Reload the entry."}</p> : <>
            <div><p className="mb-1 text-xs text-muted">Current inspector</p>{current.inspector}</div>
            {choices.length ? <>
              <FormSelect label="New inspector" isRequired isDisabled={pending} value={inspector || null}
                options={choices.map(person => person.id)}
                optionLabels={Object.fromEntries(choices.map(person => [person.id, person.name]))}
                onChange={value => { setInspector(String(value ?? "")); setError(""); }} />
              <TextField isRequired isReadOnly={pending} value={reason} onChange={setReason}>
                <Label>Reason for reassignment</Label>
                <TextArea fullWidth rows={3} maxLength={2000} className="rounded-field border border-border bg-field shadow-none" />
              </TextField>
            </> : <p role="status">No eligible replacement. Check aircraft assignments and inspector licenses.</p>}
          </>}
          {error && <p role="alert" className="text-danger">{error}</p>}
        </Modal.Body>
        <Modal.Footer>
          <Button size="sm" variant="outline" isDisabled={pending} onPress={() => close()}>Cancel</Button>
          <Button size="sm" isPending={pending} isDisabled={!selected || !reason.trim()} onPress={submit}>Reassign</Button>
        </Modal.Footer>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}

export function InspectionReview({ entry, close }: InspectionDialogProps) {
  const items = useInspections(entry.id);
  const current = items?.find(item => item.canReview && item.decision === "pending");
  const [pending, start] = useTransition();
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState("");
  const [license, setLicense] = useState("");
  const [points, setPoints] = useState<Point[]>([]);
  const [error, setError] = useState("");
  const selected = current?.licenses.length === 1 ? current.licenses[0] : current?.licenses.find(item => item.id === license);

  function submit(decision: InspectionDecision) {
    if (!current || pending) return;
    setError("");
    start(async () => {
      try {
        const problem = await reviewInspection(entry.id, current.id, decision, current.assignmentRevision);
        if (problem) return setError(problem);
        if (current.deferral) close(decision.approve ? "Inspection approved. DMI resolved." : "Work returned. DMI remains active.");
        else close(decision.approve ? "Inspection approved." : "Work returned for revision.");
      } catch {
        setError("Unable to confirm the decision. Reload to check the entry.");
      }
    });
  }

  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-2xl">
        <Modal.Header className="gap-1">
          <Modal.Heading>{returning ? "Return for revision" : "Review inspection"} · {entry.folio}</Modal.Heading>
          <p className="text-sm text-muted">{entry.registration} · {entry.station}{entry.ata && " · ATA " + entry.ata}</p>
        </Modal.Header>
        <Modal.Body className="grid gap-4 text-sm wrap-anywhere">
          {!current ? <p role="status">{items === undefined ? "Loading inspection…" : "Inspection unavailable. Reload the entry."}</p> : <>
            <div><h3 className="mb-1 text-xs text-muted">Discrepancy</h3>
              <p className="whitespace-pre-wrap">{entry.detail}</p>
            </div>
            {current.deferral && <DeferralSummary item={current.deferral} />}
            <InspectionDetails item={current} />
            {returning ? <TextField isRequired isReadOnly={pending} value={reason} onChange={setReason}>
              <Label>Reason for return</Label>
              <TextArea fullWidth rows={3} maxLength={2000} className="rounded-field border border-border bg-field shadow-none" />
            </TextField> : current.licenses.length ? <>
              <FormSelect label="Inspector license" isRequired isDisabled={pending}
                options={current.licenses.map(item => item.id)} value={selected?.id ?? null}
                optionLabels={Object.fromEntries(current.licenses.map(item =>
                  [item.id, [item.type, item.number, item.authority].join(" · ")]))}
                onChange={value => { setLicense(String(value ?? "")); setPoints([]); setError(""); }} />
              <SignaturePad points={points} change={value => { setPoints(value); setError(""); }} disabled={pending} />
            </> : <p role="status">No eligible inspector license. Check Crew documents and account permissions.</p>}
          </>}
          {error && <p role="alert" className="text-danger">{error}</p>}
        </Modal.Body>
        <Modal.Footer>
          <Button size="sm" variant="outline" isDisabled={pending} onPress={() => close()}>Cancel</Button>
          {current && (returning ? <Button size="sm" isPending={pending} isDisabled={!reason.trim()}
            onPress={() => submit({ approve: false, reason })}>Confirm return</Button> : <>
            <Button size="sm" variant="secondary" isDisabled={pending}
              onPress={() => { setReturning(true); setError(""); setPoints([]); }}>Return for revision</Button>
            <Button size="sm" isPending={pending} isDisabled={!selected} onPress={() => {
              if (selected) submit({ approve: true, license: selected.id, revision: selected.revision, strokes: points });
            }}>Sign and approve</Button>
          </>)}
        </Modal.Footer>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
