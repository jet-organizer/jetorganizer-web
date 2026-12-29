"use client";

import { Button, Disclosure, FieldError, Form, Label, Modal, TextArea, TextField } from "@heroui/react";
import { useEffect, useState } from "react";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import { formatRecordDate } from "@/shared/ui/record-table";
import { saveCorrection, signedActions } from "./correction-action";
import { actionNames, validateCorrection, type CorrectionInput, type CorrectionTask, type Point,
  type Proposal, type SignedLog } from "./corrections";
import { SignaturePad } from "./signature-pad";

function utc(value: string) {
  return new Date(value).toLocaleString("en-US", { timeZone: "UTC" }) + " UTC";
}

function Comparison({ proposal: p }: { proposal: Proposal }) {
  return <div className="grid gap-2 wrap-anywhere">
    <p className="text-xs text-muted">Requested and signed by {p.requester} · {utc(p.signedAt)}</p>
    {[["Before", p.before], ["Proposed", p.after], ["Reason", p.reason]].map(([label, text]) =>
      <div key={label}>
        <p className="text-xs text-muted">{label}</p>
        <p className="whitespace-pre-wrap">{text}</p>
      </div>)}
    {p.inspectedAt && <p className="text-xs text-muted">Inspected by {p.inspector} · {utc(p.inspectedAt)}</p>}
    {p.reviewedAt && <p className="text-xs text-muted">Reviewed by {p.reviewer} · {utc(p.reviewedAt)}</p>}
    {p.rejection && <p className="whitespace-pre-wrap">Rejection reason · {p.rejection}</p>}
    {p.stale ? <p>This request is outdated. Reject it before submitting a new correction.</p>
      : p.needsInspector && p.decision === "pending" && <p>Waiting for the original inspector’s signature.</p>}
  </div>;
}

export function SignedActions({ id, open }: { id: string; open: (task: CorrectionTask) => void }) {
  const [log, setLog] = useState<SignedLog | null>();
  useEffect(() => {
    let active = true;
    signedActions(id).catch(() => null).then(data => { if (active) setLog(data); });
    return () => { active = false; };
  }, [id]);

  if (log === undefined) return <p role="status">Loading signed actions…</p>;
  if (!log) return <p role="alert">Signed actions unavailable. Reopen to retry.</p>;
  return <section className="grid gap-3 border-t border-separator pt-4 wrap-anywhere">
    <h3 className="font-medium">Signed actions</h3>
    {log.actions.map(action => {
      const pending = action.history.find(item => item.decision === "pending");
      const past = action.history.filter(item => item.decision !== "pending");
      const files = (action.attachments ?? []).map(file => ({ ...file, source: "maintenance" as const }));
      return <article key={action.id} className="grid gap-2 rounded-[9px] border border-border p-3">
        <div>
          <h4 className="font-medium">{action.signoff === "resolve_watch" ? "Watch resolution" : actionNames[action.kind]} · Version {action.version}</h4>
          {action.executionDate && <p className="text-xs text-muted">Executed {formatRecordDate(action.executionDate)}</p>}
          <p className="text-xs text-muted">{action.actor} · {utc(action.signedAt)}</p>
          {action.inspectedAt && <p className="text-xs text-muted">Inspected by {action.inspectorName} · {utc(action.inspectedAt)}</p>}
        </div>
        {action.release ? <dl className="grid gap-2 sm:grid-cols-2">
          <div><dt className="text-xs text-muted">Type of inspection</dt><dd>{action.detail}</dd></div>
          <div><dt className="text-xs text-muted">Station</dt><dd>{action.release.station}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-muted">License · Local test only</dt>
            <dd>{action.release.type} · {action.release.license} · {action.release.authority}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-muted">Corrective action · Version {action.release.workVersion}</dt>
            <dd className="whitespace-pre-wrap">{action.release.workDetail}</dd></div>
        </dl> : <p className="whitespace-pre-wrap">{action.detail}</p>}
        {action.deferral && <dl className="grid gap-2 sm:grid-cols-2">
          {[
            ["DMI category", action.deferral.category], ["Due (UTC)", formatRecordDate(action.deferral.due)],
            ["MEL reference", action.deferral.mel], ["Transfer number", action.deferral.transfer],
            ["Guided by (" + action.deferral.guidance + ")", action.deferral.advisor + " · " + action.deferral.advisorLicense],
            ["Pilot license", action.deferral.license],
          ].map(([label, value]) => <div key={label}>
            <dt className="text-xs text-muted">{label}</dt><dd>{value}</dd>
          </div>)}
        </dl>}
        {files.map((file, index) => <AttachmentRow key={file.id} files={files} index={index} />)}
        {action.canRequest && <Button size="sm" className="justify-self-start" variant="outline"
          onPress={() => open({ kind: "request", action, latest: log.latest })}>Request correction</Button>}
        {action.ownAction && !action.canRequest && <p className="text-xs text-muted">Check your assignment and original license to request a correction.</p>}
        {pending && <div className="grid gap-2 border-t border-separator pt-3">
          <h4 className="font-medium">Pending correction</h4>
          <Comparison proposal={pending} />
          {pending.canInspect && <Button size="sm" className="justify-self-start"
            onPress={() => open({ kind: "inspect", action, proposal: pending })}>Inspect correction</Button>}
          {pending.canReview && <Button size="sm" className="justify-self-start"
            onPress={() => open({ kind: "review", action, proposal: pending })}>Review correction</Button>}
        </div>}
        {!!past.length && <Disclosure>
          <Disclosure.Heading>
            <Button slot="trigger" size="sm" variant="ghost" className="w-full justify-between">
              Correction history ({past.length})<Disclosure.Indicator />
            </Button>
          </Disclosure.Heading>
          <Disclosure.Content>
            <Disclosure.Body className="grid gap-3">
              {past.map(p => <section key={p.id} className="grid gap-1 border-t border-separator pt-2">
                <h4 className="font-medium">{p.decision === "approved" ? "Approved" : "Rejected"} · Version {p.version}</h4>
                <Comparison proposal={p} />
              </section>)}
            </Disclosure.Body>
          </Disclosure.Content>
        </Disclosure>}
      </article>;
    })}
  </section>;
}

export function CorrectionDialog({ entry, task, close }: {
  entry: { id: string; folio: string; registration: string };
  task: CorrectionTask; close: (message?: string) => void;
}) {
  const { action } = task;
  const [detail, setDetail] = useState(action.detail);
  const [reason, setReason] = useState("");
  const [strokes, setStrokes] = useState<Point[]>([]);
  const [rejecting, setRejecting] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const title = task.kind === "request" ? "Request correction" : task.kind === "inspect" ? "Inspect correction" : "Review correction";
  const canApprove = task.kind === "review" && !task.proposal.stale && !task.proposal.needsInspector;
  const reject = task.kind === "review" && (rejecting || !canApprove);
  const label = task.kind === "request" ? "Sign and request" : task.kind === "inspect" ? "Sign as inspector"
    : reject ? "Confirm rejection" : "Approve correction";

  async function submit() {
    if (pending) return;
    const input: CorrectionInput = task.kind === "request"
      ? { kind: "request", revision: action.id, latest: task.latest, detail, reason, strokes }
      : task.kind === "inspect" ? { kind: "inspect", proposal: task.proposal.id, strokes }
      : reject ? { kind: "reject", proposal: task.proposal.id, reason } : { kind: "approve", proposal: task.proposal.id };
    if (task.kind === "request" && detail.trim() === action.detail.trim()) return setError("Change the action text before signing.");
    const warning = validateCorrection(input);
    if (warning) return setError(warning);
    setPending(true);
    setError("");
    try {
      const problem = await saveCorrection(entry.id, input);
      if (problem) return setError(problem);
      close({ request: "Correction requested.", inspect: "Inspection signed.", approve: "Correction approved.",
        reject: "Correction rejected." }[input.kind]);
    } catch {
      setError("Unable to confirm this change. Reload to check its status.");
    } finally {
      setPending(false);
    }
  }

  function edit(value: string, update: (text: string) => void) {
    setStrokes([]);
    setError("");
    update(value);
  }

  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-xl">
        <Modal.Header className="gap-1">
          <Modal.Heading>{title}</Modal.Heading>
          <p className="text-sm text-muted wrap-anywhere">{entry.folio} · {entry.registration} · {actionNames[action.kind]} v{action.version}</p>
        </Modal.Header>
        <Form className="modal-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
          <Modal.Body className="space-y-4 text-sm wrap-anywhere">
            {task.kind === "request" ? <>
              <div>
                <h3 className="text-xs text-muted">Current text · {action.actor}</h3>
                <p className="whitespace-pre-wrap">{action.detail}</p>
              </div>
              <TextField isRequired value={detail} onChange={value => edit(value, setDetail)} isReadOnly={pending}>
                <Label>Corrected text</Label>
                <TextArea fullWidth rows={3} maxLength={12000} className="border border-border bg-field shadow-none" />
                <FieldError />
              </TextField>
            </> : <Comparison proposal={task.proposal} />}
            {(task.kind === "request" || reject) &&
              <TextField isRequired value={reason} onChange={value => edit(value, setReason)} isReadOnly={pending}>
                <Label>{reject ? "Reason for rejection" : "Reason for correction"}</Label>
                <TextArea fullWidth rows={2} maxLength={2000} className="border border-border bg-field shadow-none" />
                <FieldError />
              </TextField>}
            {task.kind !== "review" && <>
              <SignaturePad points={strokes} change={value => { setStrokes(value); setError(""); }} disabled={pending} />
              <p className="text-xs text-muted">By signing, I confirm this correction under my original license.
                {task.kind === "request" && action.inspector && " The original inspector must also sign."} An independent manager must approve it.</p>
            </>}
            {task.kind === "review" && !reject && <p>Approval publishes the proposed text under the same folio.</p>}
          </Modal.Body>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Modal.Footer className="flex-wrap">
            <Button size="sm" type="button" variant="outline" isDisabled={pending} onPress={() => close()}>Cancel</Button>
            {canApprove && <Button size="sm" type="button" variant="ghost" isDisabled={pending}
              onPress={() => { setError(""); setRejecting(!rejecting); }}>{rejecting ? "Back" : "Reject"}</Button>}
            <Button size="sm" type="submit" variant={reject ? "danger" : "primary"} isPending={pending}>{label}</Button>
          </Modal.Footer>
        </Form>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
