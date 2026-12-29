"use client";

import { Button, Form, Modal, Spinner } from "@heroui/react";
import { Building2, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { repairPreview, sendRepair } from "./repair-action";
import { repairBody, repairSubject, type RepairPreview } from "./repair";
import { validMailbox } from "./tracking-mail";
import type { Discrepancy } from "./maintenance";

const outcomes = {
  sent: "Accepted by SendGrid", simulated: "Saved locally", failed: "Failed",
  unconfirmed: "Unconfirmed", sending: "Sending",
};
const messages = {
  sent: "Repair request accepted for delivery.",
  simulated: "Saved to the local outbox. No email was sent.",
  failed: "Send failed. Close and reopen to review the details before retrying.",
  changed: "The request could not be confirmed. Reopen to check the entry, vendor and delivery history.",
  unconfirmed: "Delivery is unconfirmed. Check the last attempt before sending again.",
};

export function MaintenanceRepair({ entry, close }: { entry: Discrepancy; close: () => void }) {
  const router = useRouter();
  const [preview, setPreview] = useState<RepairPreview | null>();
  const [vendorId, setVendorId] = useState("");
  const [address, setAddress] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<keyof typeof messages>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    repairPreview(entry.id).catch(() => null).then(data => { if (active) setPreview(data); });
    return () => { active = false; };
  }, [entry.id]);

  const current = preview?.current;
  const vendor = preview?.vendors.find(item => item.id === vendorId);
  const email = address.trim();
  const last = preview?.history[0];
  const resend = preview?.history.some(item => item.outcome === "sent" || item.outcome === "simulated");
  const warning = !preview || !current ? null : !preview.configured ? "Repair email is not configured."
    : !preview.vendors.length ? "No vendors are available for this account."
    : last?.outcome === "sending" ? "A send is in progress. Reopen to check the result." : null;
  const editable = preview && current && !warning && !result;

  async function confirm() {
    if (pending || !editable || !reviewing || !vendor || !validMailbox(email)) return;
    setPending(true);
    try {
      const outcome = await sendRepair({ id: entry.id, request: crypto.randomUUID(), previous: last?.id ?? null,
        local: preview.local, revision: current.revision, vendor: vendor.id, company: vendor.name, email });
      setResult(outcome);
      const updated = await repairPreview(entry.id).catch(() => null);
      if (updated) setPreview(updated);
    } catch {
      setResult("unconfirmed");
    } finally {
      setPending(false);
      router.refresh();
    }
  }

  return <Modal.Backdrop isOpen isDismissable={!pending} isKeyboardDismissDisabled={pending}
    onOpenChange={open => { if (!open && !pending) close(); }}>
    <Modal.Container placement="center" scroll="inside">
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-lg">
        {!pending && <Modal.CloseTrigger aria-label="Close repair request" />}
        <Modal.Header className="gap-1 pr-12">
          <Modal.Heading>{reviewing && !result ? "Review repair request" :
            entry.canRepair ? "Send for repair" : "Repair history"}</Modal.Heading>
          <p className="text-xs text-muted">{entry.folio} · {entry.registration}</p>
        </Modal.Header>
        <Form className="modal-form" onSubmit={event => {
          event.preventDefault();
          if (!editable || reviewing || pending) return;
          if (!vendor || !validMailbox(email)) return setError("Select a vendor and enter one valid technician email.");
          setError("");
          setReviewing(true);
        }}>
          <Modal.Body className="flex flex-col gap-4 text-sm wrap-anywhere">
            {preview === undefined && <Spinner size="sm" aria-label="Loading repair request" />}
            {preview === null && <p role="alert">Repair request unavailable. Reopen to check your access.</p>}
            {preview && !current && !result && !preview.history.length && <p>This entry is no longer eligible for repair.</p>}
            {warning && <p role="status">{warning}</p>}
            {editable && (!reviewing ? <>
              <section className="grid gap-1">
                <h3 className="text-xs text-muted">Discrepancy</h3>
                <p className="whitespace-pre-wrap">{current.report.detail}</p>
              </section>
              <FormSelect label="Vendor" icon={Building2} isRequired options={preview.vendors.map(v => v.id)}
                optionLabels={Object.fromEntries(preview.vendors.map(v => [v.id, v.name]))}
                value={vendorId || null} onChange={v => { setVendorId(String(v ?? "")); setAddress(""); setError(""); }} />
              <FormField name="email" label="Technician email" type="email" isRequired value={address}
                onChange={value => { setAddress(value); setError(""); }} />
              {error && <p role="alert" className="text-danger">{error}</p>}
            </> : vendor && <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                <dt className="text-muted">Vendor</dt><dd>{vendor.name}</dd>
                <dt className="text-muted">To</dt><dd>{email}</dd>
                <dt className="text-muted">Subject</dt><dd>{repairSubject}</dd>
              </dl>
              <p className="whitespace-pre-wrap rounded-[9px] border border-border p-3 text-sm">
                {repairBody(current.report, vendor.name, "[Secure link]", "[Generated on send]")}
              </p>
              {resend && <p>A successful resend replaces the previous link.</p>}
            </>)}
            {editable && preview.local && <p className="text-xs text-muted">Test mode. This saves a local copy only.</p>}
            {result && <p role="status">{messages[result]}</p>}
            {!result && last?.outcome === "unconfirmed" && <p role="status">{messages.unconfirmed}</p>}
            {!!preview?.history.length && (!reviewing || result) && <section className="border-t border-separator pt-3">
              <h3 className="font-medium">Repair history</h3>
              <ol className="divide-y divide-separator">{preview.history.map(item => <li key={item.id} className="grid gap-1 py-2 text-xs">
                <p className="font-medium">{item.vendor} · {outcomes[item.outcome]}</p>
                <p>{item.email}</p>
                <p className="text-muted">Rev. {item.number} · {item.actor} · {new Date(item.at).toLocaleString("en-US", { timeZone: "UTC" })} UTC</p>
              </li>)}</ol>
            </section>}
          </Modal.Body>
          <Modal.Footer>
            <Button type="button" size="sm" variant="outline" isDisabled={pending} onPress={close}>{editable ? "Cancel" : "Close"}</Button>
            {editable && (!reviewing ? <Button key="review" size="sm" type="submit">Review email</Button> : <>
              <Button type="button" size="sm" variant="outline" isDisabled={pending} onPress={() => setReviewing(false)}>Back</Button>
              <Button type="button" size="sm" isPending={pending} onPress={confirm}>
                <Send aria-hidden size={14} />{preview.local ? resend ? "Simulate resend" : "Simulate send" : resend ? "Send again" : "Send email"}
              </Button>
            </>)}
          </Modal.Footer>
        </Form>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
