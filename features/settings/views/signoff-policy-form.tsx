"use client";

import { Button, Card, Checkbox, Modal } from "@heroui/react";
import { FormSelect } from "@/shared/ui/form-fields";
import { useState, useTransition } from "react";
import { signoffLabels, type Operation } from "@/features/logbooks/signoff";
import { loadSignoffSettings, saveSignoffSettings } from "../models/signoff-actions";
import {
  includesPermission, maintenanceLicenses, policyChanges,
  type Permission, type SignoffSettings,
} from "../models/signoff-policy";

const operations = Object.keys(signoffLabels) as Operation[];
const timestamp = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  timeZone: "UTC", timeZoneName: "short",
});

function Changes({ changes, saved = false }: { changes: ReturnType<typeof policyChanges>; saved?: boolean }) {
  const labels = saved ? ["Enabled", "Disabled"] : ["Enable", "Disable"];
  return <ul className="space-y-1 text-[13px]">
    {changes.map(({ type, operation, enabled, scope }) =>
      <li key={[scope, type, operation].join("-")}>
        {scope === "required" ? <span className="font-medium">{enabled ? "Always inspect" : "Inspect when required"}</span>
          : <><span className="font-medium">{enabled ? labels[0] : labels[1]}</span> · {scope === "inspector" ? "Inspector" : "Technician"} · {type}</>}
        {" · "}{signoffLabels[operation]}
      </li>)}
  </ul>;
}

function PolicyHistory({ settings, close }: { settings: SignoffSettings; close: () => void }) {
  const [history, setHistory] = useState(settings.history);
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const oldest = history.at(-1)?.revision;

  function loadMore() {
    setError(false);
    start(async () => {
      try {
        const page = await loadSignoffSettings(oldest);
        if (page?.account !== settings.account || !page.history.length) return setError(true);
        setHistory(current => [...current, ...page.history]);
      } catch {
        setError(true);
      }
    });
  }

  return <Modal.Backdrop isOpen onOpenChange={open => { if (!open) close(); }}>
    <Modal.Container>
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-lg">
        <Modal.Header><Modal.Heading>Signoff history · {settings.name}</Modal.Heading></Modal.Header>
        <Modal.Body>
          <ol className="divide-y divide-border">
            {history.map(change => <li key={change.revision} className="space-y-2 py-3 first:pt-0">
              <p className="text-sm font-medium wrap-anywhere">{change.actor}
                <span className="text-xs font-normal text-muted"> · {timestamp.format(new Date(change.at))}</span>
              </p>
              <Changes saved changes={policyChanges(change.previous, change.policy)} />
            </li>)}
          </ol>
          {error && <p role="alert" className="text-sm text-danger">Could not load history. Reload and try again.</p>}
          {oldest && oldest > 1 && <Button size="sm" variant="secondary" isPending={pending} onPress={loadMore}>Load more</Button>}
        </Modal.Body>
        <Modal.Footer><Button size="sm" variant="outline" onPress={close}>Close</Button></Modal.Footer>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}

export function SignoffPolicyForm({ settings }: { settings: SignoffSettings }) {
  const [draft, setDraft] = useState(settings.policy);
  const [dialog, setDialog] = useState<"confirm" | "history" | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const latest = settings.history[0];
  const changes = policyChanges(settings.policy, draft);
  const types = [...new Set([...maintenanceLicenses, ...settings.policy.flatMap(row => row.scope ? [] : [row.type])])];

  function toggle(permission: Permission, selected: boolean) {
    setDraft(current => selected ? [...current, permission]
      : current.filter(row => !includesPermission([row], permission)));
  }

  function save() {
    setError("");
    start(async () => {
      try {
        const result = await saveSignoffSettings(settings.account, settings.revision,
          draft.filter(row => row.scope || maintenanceLicenses.includes(row.type)), !!settings.supportsInspections);
        if (result.error) return setError(result.error);
        setDialog(null);
      } catch {
        setError("Could not confirm the update. Reload to check permissions.");
      }
    });
  }

  function licenseMatrix(inspecting: boolean) {
    return (
      <div className="divide-y divide-border rounded-[9px] border border-border text-[13px]">
        <div aria-hidden="true" className="hidden grid-cols-4 items-center px-3 py-2.5 text-center text-xs font-medium text-muted sm:grid">
          <span className="text-left">License type</span>
          {operations.map(operation => <span key={operation}>{signoffLabels[operation]}</span>)}
        </div>
        {(inspecting ? maintenanceLicenses : types).map(type => {
          const managed = maintenanceLicenses.includes(type);
          return <fieldset key={type} className="grid min-w-0 items-center gap-y-3 px-3 py-3 sm:grid-cols-4">
            <legend className="sr-only">{type}</legend>
            <span aria-hidden="true" className="font-medium wrap-anywhere">{type}{!managed && " (view only)"}</span>
            {operations.map(operation => {
              const permission: Permission = inspecting ? { type, operation, scope: "inspector" } : { type, operation };
              return <Checkbox key={operation} variant="secondary" className="sm:justify-self-center"
                isSelected={includesPermission(draft, permission)} isDisabled={!settings.editable || !managed || pending}
                onChange={selected => toggle(permission, selected)}>
                <Checkbox.Content className="gap-2 text-[13px]">
                  <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
                  <span className="sm:sr-only"><span className="sr-only">{inspecting ? "Inspector" : "Technician"} · {type} · </span>{signoffLabels[operation]}</span>
                </Checkbox.Content>
              </Checkbox>;
            })}
          </fieldset>;
        })}
      </div>
    );
  }

  return <Card className="gap-4 rounded-[9px] border border-border p-4 shadow-none sm:p-5">
    <Card.Header>
      <Card.Title className="text-sm font-medium">Maintenance signoff</Card.Title>
      <Card.Description className="text-[13px] wrap-anywhere">
        Signing permissions for {settings.name}.{!settings.editable && " View only."}
      </Card.Description>
    </Card.Header>
    <Card.Content className="flex flex-col gap-3">
      <h3 className="text-sm font-medium">Technician licenses</h3>
      {licenseMatrix(false)}
      {settings.supportsInspections && <>
        <h3 className="mt-2 text-sm font-medium">Inspection requirements</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          {operations.map(operation => {
            const permission: Permission = { scope: "required", operation };
            return <FormSelect key={operation} label={signoffLabels[operation]} options={["When required", "Always"]}
              value={includesPermission(draft, permission) ? "Always" : "When required"}
              isDisabled={!settings.editable || pending} onChange={value => toggle(permission, value === "Always")} />;
          })}
        </div>
        <h3 className="mt-2 text-sm font-medium">Inspector licenses</h3>
        {licenseMatrix(true)}
        {draft.some(row => row.scope === "required" && !draft.some(other =>
          other.scope === "inspector" && other.operation === row.operation)) &&
          <p role="status" className="text-xs text-muted">Actions that always require inspection stay blocked without an inspector license.</p>}
      </>}
      {latest && <p className="text-xs text-muted wrap-anywhere">Last updated by {latest.actor} · {timestamp.format(new Date(latest.at))}</p>}
    </Card.Content>
    {(latest || settings.editable) && <Card.Footer className="flex flex-wrap justify-end gap-2">
      {latest && <Button size="sm" variant="outline" className="mr-auto" onPress={() => setDialog("history")}>View history</Button>}
      {settings.editable && <>
        {changes.length > 0 && <Button size="sm" variant="ghost" onPress={() => setDraft(settings.policy)}>Cancel</Button>}
        <Button size="sm" isDisabled={!changes.length} onPress={() => { setError(""); setDialog("confirm"); }}>Save changes</Button>
      </>}
    </Card.Footer>}
    {dialog === "history" && <PolicyHistory settings={settings} close={() => setDialog(null)} />}
    {dialog === "confirm" && <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={open => { if (!open && !pending) setDialog(null); }}>
      <Modal.Container>
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
          <Modal.Header><Modal.Heading>Update signoff permissions?</Modal.Heading></Modal.Header>
          <Modal.Body className="flex flex-col gap-3">
            <p className="text-sm wrap-anywhere">Changes apply immediately to new signatures for {settings.name}.</p>
            <Changes changes={changes} />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </Modal.Body>
          <Modal.Footer>
            <Button size="sm" variant="outline" isDisabled={pending} onPress={() => setDialog(null)}>Cancel</Button>
            <Button size="sm" isPending={pending} onPress={save}>Confirm changes</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>}
  </Card>;
}
