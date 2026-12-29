"use client";

import { Button, Modal, Spinner } from "@heroui/react";
import { Send } from "lucide-react";
import { useEffect, useState } from "react";
import { sendTracking, trackingPreview } from "./tracking-action";
import { trackingSubject, type TrackingPreview } from "./tracking-mail";
import type { Discrepancy } from "./maintenance";

const status = {
  sent: "Accepted by SendGrid", simulated: "Saved locally", failed: "Failed",
  unconfirmed: "Unconfirmed", sending: "Sending",
};
const messages = {
  sent: "SendGrid accepted the email for delivery.",
  simulated: "Saved to the local outbox. No email was sent.",
  failed: "The email could not be sent. Review the details and try again.",
  unconfirmed: "Delivery is unconfirmed. Check the last attempt before sending again.",
  changed: "Unable to confirm this request. Reopen the logbook to check the revision, recipients and history.",
};

export function MaintenanceTracking({ entry, revision, pdf, filename }: {
  entry: Discrepancy; revision: string; pdf: Blob; filename: string;
}) {
  const [details, setDetails] = useState<TrackingPreview>();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<keyof typeof messages>();

  useEffect(() => {
    let active = true;
    trackingPreview(entry.id).then(data => {
      if (active && data?.revision === revision) setDetails(data);
    }).catch(() => {});
    return () => { active = false; };
  }, [entry.id, revision]);

  if (!details) return null;
  const last = details.history[0];
  const resend = details.history.some(item => item.version === details.number && item.outcome !== "failed");
  const blocked = details.warning || last?.outcome === "sending";
  const finished = result && result !== "failed";
  const notice = details.warning ||
    (last?.outcome === "sending" ? "A send is in progress. Reopen to check the result."
      : details.local ? "Test mode. This saves a local copy only."
      : last?.outcome === "unconfirmed" ? messages.unconfirmed
      : resend ? "This revision has already been submitted. Send it again?" : null);

  async function review() {
    setChecking(true);
    setResult(undefined);
    const latest = await trackingPreview(entry.id).catch(() => null);
    if (latest?.revision === revision) setDetails(latest);
    else setResult("changed");
    setChecking(false);
    setOpen(true);
  }

  async function confirm(current: TrackingPreview) {
    if (busy || blocked || finished) return;
    setBusy(true);
    try {
      const bytes = await crypto.subtle.digest("SHA-256", await pdf.arrayBuffer());
      const digest = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
      const outcome = await sendTracking({
        id: entry.id, revision, request: crypto.randomUUID(), previous: current.history[0]?.id ?? null,
        to: current.to, cc: current.cc, local: current.local, digest,
      });
      setResult(outcome);
      const updated = await trackingPreview(entry.id).catch(() => null);
      if (updated?.revision === revision) setDetails(updated);
      else if (outcome === "failed") setResult("changed");
    } catch {
      setResult("unconfirmed");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button size="sm" type="button" variant="outline" isPending={checking} onPress={review}>
      <Send size={15} aria-hidden />Send to maintenance tracking
    </Button>
    {open && <Modal.Backdrop isOpen isDismissable={!busy} isKeyboardDismissDisabled={busy}
      onOpenChange={value => { if (!busy) setOpen(value); }}>
      <Modal.Container placement="center" scroll="inside">
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-lg">
          {!busy && <Modal.CloseTrigger aria-label="Close tracking confirmation" />}
          <Modal.Header className="gap-1 pr-12">
            <Modal.Heading>Send to maintenance tracking</Modal.Heading>
            <p className="text-xs text-muted">{entry.folio} · Rev. {details.number}</p>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4">
            {result !== "changed" && <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">To</dt><dd className="break-all">{details.to}</dd>
              {details.cc && <><dt className="text-muted">CC</dt><dd className="break-all">{details.cc}</dd></>}
              <dt className="text-muted">Subject</dt><dd>{trackingSubject(entry.registration, entry.folio)}</dd>
              <dt className="text-muted">Attachment</dt><dd className="break-all">{filename}</dd>
            </dl>}
            {result !== "changed" && details.history.length > 0 && <section className="border-t border-separator pt-3">
              <h3 className="text-sm font-medium">Delivery history</h3>
              <ol className="divide-y divide-separator">
                {details.history.map(item => <li key={item.id} className="space-y-1 py-2 text-xs">
                  <div className="flex flex-wrap justify-between gap-1 font-medium">
                    <span>Rev. {item.version} · {status[item.outcome]}</span>
                    <time dateTime={item.at}>{new Date(item.at).toLocaleString("en-US", { timeZone: "UTC" })} UTC</time>
                  </div>
                  <p className="break-words text-muted">{item.actor} · {item.to}{item.cc && " · CC " + item.cc}</p>
                </li>)}
              </ol>
            </section>}
            {result ? <p role="status" className="text-sm">{messages[result]}</p>
              : notice && <p role="status" className="text-sm text-muted">{notice}</p>}
          </Modal.Body>
          <Modal.Footer>
            <Button size="sm" variant="outline" isDisabled={busy} onPress={() => setOpen(false)}>
              {finished || blocked ? "Close" : "Cancel"}
            </Button>
            {!finished && !blocked && <Button size="sm" variant="primary" isDisabled={busy} onPress={() => confirm(details)}>
              {busy && <Spinner size="sm" aria-label="Sending" />}
              {details.local ? resend ? "Simulate resend" : "Simulate send" : resend ? "Send again" : "Send email"}
            </Button>}
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>}
  </>;
}
