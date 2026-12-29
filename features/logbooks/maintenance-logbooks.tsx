"use client";

import { Button, Chip, Dropdown, Modal } from "@heroui/react";
import { Ban, CalendarDays, CalendarClock, CircleCheck, CircleDot, Ellipsis, Eye, FileText, Hash, ListFilter, Plane, Printer, Radio, UserRound, UserRoundPen, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatRecordDate, RecordTable } from "@/shared/ui/record-table";
import { AttachmentRow } from "@/features/crew/views/attachment-row";
import { ReportHistory } from "./report-history";
import type { CorrectionTask } from "./corrections";
import { CorrectionDialog, SignedActions } from "./signed-actions";
import { InspectionHistory, InspectionReview, ReassignInspector } from "./inspection-review";
import { MaintenanceDeferral } from "./maintenance-deferral";
import { MaintenancePrint } from "./maintenance-print";
import { MaintenanceRepair } from "./maintenance-repair";
import { MaintenanceRelease, type ReleaseTarget } from "./maintenance-release";
import { MaintenanceSignoff } from "./maintenance-signoff";
import { AircraftReadings, MaintenanceReport } from "./maintenance-report";
import { discrepancyTotals, matchesStatus, type Discrepancy, type ReportOptions } from "./maintenance";

const columns = [
  { id: "folio", label: "Folio", icon: Hash, isRowHeader: true },
  { id: "registration", label: "Aircraft", icon: Plane },
  { id: "detail", label: "Discrepancy", icon: FileText, className: "w-[26%]",
    format: (value: string) => value.length > 100 ? value.slice(0, 100) + "…" : value },
  { id: "reporter", label: "Reported by", icon: UserRound },
  { id: "date", label: "Entry date", icon: CalendarDays, format: formatRecordDate },
  { id: "status", label: "Status", icon: Radio },
  { id: "due", label: "DMI due", icon: CalendarClock, format: formatRecordDate },
] as const;

const indicators = [
  { label: "Open", icon: CircleDot, caption: "Open entries" },
  { label: "Closed", icon: CircleCheck, caption: "Closed entries" },
  { label: "MWI", icon: Eye, caption: "Watch items (MWI)" },
  { label: "DMI", icon: CalendarClock, caption: "Deferred items (DMI)" },
] as const;
const statuses = [
  { label: "All statuses", icon: ListFilter }, ...indicators,
  { label: "Closed/DMI", icon: CalendarClock }, { label: "Voided", icon: Ban },
  { label: "Awaiting inspection", icon: Eye }, { label: "Returned", icon: FileText },
  { label: "Awaiting inspector", icon: Eye }, { label: "Pending review", icon: FileText },
];

function Status({ row }: { row: Discrepancy }) {
  return <div className="flex flex-wrap items-center justify-end gap-1 md:justify-start">
    <Chip size="sm" variant="soft" color={row.status === "Closed" && !row.dmi ? "success" : "default"}>
      {row.status}
    </Chip>
    {row.released && <Chip size="sm" variant="soft" color="success">Released</Chip>}
    {row.repairSent && <Chip size="sm" variant="soft">{row.repairSimulated ? "Repair simulated" : "Sent for repair"}</Chip>}
    {row.mwi && <Chip size="sm" variant="soft" color="accent">MWI</Chip>}
    {row.dmi && <Chip size="sm" variant="soft" color="warning">DMI</Chip>}
    {row.expired && <Chip size="sm" variant="soft" color="danger">Expired</Chip>}
    {row.inspection && <Chip size="sm" variant="soft" color="warning">{row.inspection}</Chip>}
    {row.correction && <Chip size="sm" variant="soft" color="warning">{row.correction}</Chip>}
  </div>;
}

export function MaintenanceLogbooks({ rows, options, testDate }: { testDate?: string; rows: Discrepancy[]; options: ReportOptions | null }) {
  // Keep the revision the user opened, even if a background refresh updates rows.
  const [form, setForm] = useState<"new" | Discrepancy>();
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<string>();
  const [task, setTask] = useState<CorrectionTask>();
  const [actionNotice, setActionNotice] = useState("");
  const [review, setReview] = useState<Discrepancy>();
  const [reassignment, setReassignment] = useState<Discrepancy>();
  const [printing, setPrinting] = useState<Discrepancy>();
  const [repair, setRepair] = useState<Discrepancy>();
  const [release, setRelease] = useState<ReleaseTarget>();
  const [signoff, setSignoff] = useState<Discrepancy>();
  const [deferral, setDeferral] = useState<Discrepancy>();
  const router = useRouter();
  useEffect(() => {
    if (!testDate || !rows.some(row => row.dmi && !row.expired)) return;
    const midnight = Date.parse(testDate + "T00:00:00Z") + 86_400_000;
    const timer = setTimeout(() => router.refresh(), Math.max(1000, midnight - Date.now() + 1000));
    return () => clearTimeout(timer);
  }, [testDate, rows, router]);
  const entry = rows.find(row => row.id === selected);
  const totals = discrepancyTotals(rows);
  const registrations = [...new Set(rows.map(row => row.registration))].sort();
  return <>
    {notice && <p className="mx-6 mt-4 text-sm text-success" role="status">{notice}</p>}
    <RecordTable headingId="maintenance-heading" title="Maintenance Logbooks" icon={Wrench}
      itemName="discrepancy" itemPlural="discrepancies" rows={rows} columns={columns}
      defaultSort="date" newestFirst isLoading={false} addLabel="Add new entry"
      onAdd={options?.fleet.length ? () => { setNotice(""); setForm("new"); } : undefined}
      emptyDescription="No discrepancies are available for the aircraft you can access."
      summary={
        <dl className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="All accessible discrepancies before filters">
          {indicators.map(({ label, caption, icon: Icon }) => (
            <div key={label} className="rounded-[9px] border border-border px-3.5 py-3">
              <dt className="flex items-center gap-2 text-xs text-(--home-secondary)">
                <Icon aria-hidden="true" size={15} className="shrink-0" />{caption}
              </dt>
              <dd className="mt-1.5 text-2xl font-medium tabular-nums">{totals[label].toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
      }
      secondaryFilter={{ label: "aircraft", options: ["All aircraft", ...registrations].map(label => ({ label, icon: Plane })),
        getValue: row => row.registration }}
      statusOptions={testDate ? [...statuses, { label: "Expired", icon: CalendarClock }] : statuses} matchesStatus={matchesStatus} renderStatus={row => <Status row={row} />}
      renderRowActions={row => <div className="flex flex-wrap items-center justify-end gap-1">
        <Button variant="outline" size="sm" aria-label={`View ${row.folio} for ${row.registration}`}
          onPress={() => { setActionNotice(""); setSelected(row.id); }}>View</Button>
        <Button isIconOnly size="sm" variant="ghost" aria-label={`Print Logbook ${row.folio} for ${row.registration}`}
          onPress={() => setPrinting(row)}><Printer aria-hidden size={16} /></Button>
        {options && row.canEdit && <Button variant="ghost" size="sm" aria-label={`Edit entry ${row.folio} for ${row.registration}`}
          onPress={() => { setNotice(""); setForm(row); }}>Edit</Button>}
        {row.canInspect && <Button size="sm" variant="secondary" aria-label={`Review inspection ${row.folio} for ${row.registration}`}
          onPress={() => { setActionNotice(""); setReview(row); }}>Review inspection</Button>}
        {(row.canReassign || row.canRepair || row.hasRepairs) && <Dropdown>
          <Button isIconOnly size="sm" variant="ghost" aria-label={`More actions for ${row.folio} on ${row.registration}`}>
            <Ellipsis aria-hidden="true" size={16} />
          </Button>
          <Dropdown.Popover placement="bottom end" className="record-actions-popover">
            <Dropdown.Menu aria-label="Maintenance actions">
              {(row.canRepair || row.hasRepairs) && <Dropdown.Item id="repair"
                textValue={row.canRepair ? "Send for repair" : "Repair history"} onAction={() => setRepair(row)}>
                <Wrench aria-hidden size={14} />{row.canRepair ? "Send for repair" : "Repair history"}
              </Dropdown.Item>}
              {row.canReassign && <Dropdown.Item id="reassign" textValue="Reassign inspector" onAction={() => setReassignment(row)}>
                <UserRoundPen aria-hidden="true" size={14} />Reassign inspector
              </Dropdown.Item>}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>}
        {row.canDefer && <Button size="sm" variant="secondary" aria-label={`FC Deferral ${row.folio} for ${row.registration}`}
          onPress={() => { setNotice(""); setDeferral(row); }}>FC Deferral</Button>}
        {(row.canSignoff || row.canResolveDmi) && <Button size="sm" variant="secondary"
          aria-label={`${row.canResolveDmi ? "Resolve DMI" : "Signoff"} ${row.folio} for ${row.registration}`}
          onPress={() => { setNotice(""); setSignoff(row); }}>{row.canResolveDmi ? "Resolve DMI" : "Signoff"}</Button>}
      </div>} />

    {repair && <MaintenanceRepair entry={repair} close={() => setRepair(undefined)} />}
    {printing && <MaintenancePrint entry={printing} close={() => setPrinting(undefined)} />}
    {form && options && <MaintenanceReport options={options} entry={form === "new" ? undefined : form}
      close={() => setForm(undefined)} saved={(id, folio) => {
        setForm(undefined);
        setNotice(`Entry ${folio} ${form === "new" ? "submitted" : "updated"}.`);
        setSelected(id);
      }} />}
    {reassignment && <ReassignInspector entry={reassignment} close={message => {
      if (message) { setSelected(reassignment.id); setActionNotice(message); }
      setReassignment(undefined);
    }} />}
    {review && <InspectionReview entry={review} close={message => {
      if (message) { setSelected(review.id); setActionNotice(message); }
      setReview(undefined);
    }} />}
    {deferral && <MaintenanceDeferral entry={deferral} close={() => setDeferral(undefined)} saved={() => {
      setSelected(deferral.id);
      setDeferral(undefined);
      setActionNotice("Deferral signed. DMI remains active.");
    }} />}
    {release && <MaintenanceRelease target={release} close={saved => {
      setSelected(release.entry.id);
      setRelease(undefined);
      if (saved) setActionNotice("Airworthiness release signed in local test mode.");
    }} />}
    {signoff && <MaintenanceSignoff entry={signoff} close={() => setSignoff(undefined)} saved={(message, next) => {
      if (next) setRelease({ entry: signoff, ...next });
      setSelected(signoff.id);
      setSignoff(undefined);
      setActionNotice(message);
    }} />}
    {entry && task && <CorrectionDialog entry={entry} task={task} close={message => {
      setTask(undefined);
      setActionNotice(message ?? "");
    }} />}
    {entry && !repair && !printing && !form && !task && !release && !deferral && !signoff && !review && !reassignment && <Modal.Backdrop isOpen onOpenChange={open => { if (!open) setSelected(undefined); }}>
      <Modal.Container>
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-lg">
          <Modal.Header className="gap-1">
            <Modal.Heading className="wrap-anywhere">{entry.folio} · {entry.registration}</Modal.Heading>
            <Status row={entry} />
          </Modal.Header>
          <Modal.Body className="space-y-4 text-sm text-foreground">
            {actionNotice && <p role="status" className="text-success">{actionNotice}</p>}
            <div>
              <h2 className="mb-1 text-xs text-muted">Discrepancy</h2>
              <p className="whitespace-pre-wrap wrap-anywhere">{entry.detail}</p>
            </div>
            {entry.hasInspections && <InspectionHistory key={entry.id + entry.inspection} id={entry.id} />}
            {entry.signed && <SignedActions key={entry.id} id={entry.id} open={setTask} />}
            <dl className="grid grid-cols-1 gap-4 border-t sm:grid-cols-2 border-separator pt-4">
              {[
                ["Entry date", formatRecordDate(entry.date)], ["Reported by", entry.reporter],
                ["Station", entry.station], ["ATA", [entry.ata, entry.classification].filter(Boolean).join(" · ")],
                ["Aircraft type", entry.type], ["Serial number", entry.serial],
                ["Owner at entry", entry.owner], ["DMI due date", formatRecordDate(entry.due)],
              ].map(([label, value]) => <div key={label}>
                <dt className="mb-1 text-xs text-muted">{label}</dt>
                <dd className="wrap-anywhere">{value || "—"}</dd>
              </div>)}
            </dl>
            {entry.readings.engines && <section className="grid gap-2">
              <h3 className="font-medium">Readings at submission</h3>
              <AircraftReadings readings={entry.readings} />
            </section>}
            {entry.files.length > 0 && <section className="grid gap-2">
              <h3 className="font-medium">Attachments</h3>
              {entry.files.map((file, index) => <AttachmentRow key={file.id} files={entry.files} index={index} />)}
            </section>}
            {entry.dmi && <p className="rounded-lg border border-border p-3">The deferred item remains open until a signed resolution is recorded.</p>}
            {entry.version && <ReportHistory key={entry.revision} id={entry.id} version={entry.version} />}
          </Modal.Body>
          <Modal.Footer className="flex-wrap">
            <Button variant="outline" size="sm" onPress={() => setSelected(undefined)}>Close</Button>
            {(entry.canRepair || entry.hasRepairs) && <Button size="sm" variant="outline" onPress={() => setRepair(entry)}>
              {entry.canRepair ? "Send for repair" : "Repair history"}
            </Button>}
            <Button size="sm" variant="outline" onPress={() => setPrinting(entry)}>
              <Printer aria-hidden size={15} />Print Logbook
            </Button>
            {entry.canEdit && options && <Button size="sm" variant={entry.canSignoff ? "secondary" : "primary"}
              onPress={() => { setNotice(""); setForm(entry); }}>Edit entry</Button>}
            {entry.canInspect && <Button size="sm" onPress={() => setReview(entry)}>Review inspection</Button>}
            {entry.canReassign && <Button size="sm" variant="secondary" onPress={() => setReassignment(entry)}>Reassign inspector</Button>}
            {entry.releaseWork && <Button size="sm"
              onPress={() => setRelease({ entry, work: entry.releaseWork! })}>Airworthiness release</Button>}
            {entry.canDefer && <Button size="sm" variant="secondary" onPress={() => setDeferral(entry)}>FC Deferral</Button>}
            {(entry.canSignoff || entry.canResolveDmi) && <Button size="sm" onPress={() => { setNotice(""); setSignoff(entry); }}>
              {entry.canResolveDmi ? "Resolve DMI" : "Signoff"}
            </Button>}
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>}
  </>;
}
