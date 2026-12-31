"use client";

import { Button, Dropdown, Form, Modal } from "@heroui/react";
import { Ban, BookOpen, CalendarDays, CircleCheck, Clock, Eye, FilePenLine, FileText, Hash, History as Timeline, ListFilter, Plane, PlaneLanding, Radio, Route, UserRound } from "lucide-react";
import { useRef, useState, type SyntheticEvent } from "react";
import { PreviewContent } from "@/features/crew/views/attachment-preview";
import { activityFields, countKeys } from "@/features/users/models/pilot-activity";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { formatRecordDate, RecordActionMenu, RecordTable } from "@/shared/ui/record-table";
import { FuelFields, type Receipt, type ReceiptProps } from "./fuel-fields";
import { changeLogbook } from "./actions";
import { clocks, compareFlightDates, flightDate, landings, readLogbook, timing, validateClose, type Logbook, type Operation, type Values } from "./logbooks";
import { History, Review, ValuesList } from "./logbook-review";

const columns = [
  { id: "registration", label: "Aircraft", icon: Plane, isRowHeader: true },
  { id: "number", label: "Logbook", icon: Hash },
  { id: "route", label: "Route", icon: Route },
  { id: "date", label: "Date (UTC)", icon: CalendarDays, format: formatRecordDate },
  { id: "name", label: "Pilot flying", icon: UserRound },
  { id: "landings", label: "Landings", icon: PlaneLanding },
  { id: "status", label: "Status", icon: Radio },
] as const;
const statuses = [
  { label: "All statuses", icon: ListFilter }, { label: "Pending", icon: Clock },
  { label: "Incomplete", icon: FilePenLine }, { label: "Filled", icon: CircleCheck },
  { label: "Amended", icon: Timeline }, { label: "Voided", icon: Ban },
];
type Names = Record<string, string>;
const editable = (e: Logbook) => e.write && (e.status === "Pending" || e.status === "Incomplete");
const notices = {
  draft: "Draft saved. No activity posted.", close: "Logbook closed. Activity updated.",
  request: "Correction submitted for review.", approve: "Correction approved. Activity updated.",
  reject: "Correction rejected. Activity unchanged.", void: "Logbook voided. Activity reversed.",
};

export function AircraftLogbooks({ entries, names }: { entries: Logbook[]; names: Names }) {
  const [dialog, setDialog] = useState<Logbook>();
  const [notice, setNotice] = useState("");
  const rows = entries.map(entry => ({
    entry, id: entry.event_id + "/" + entry.route_key, registration: entry.registration,
    number: entry.number ?? "—", route: entry.origin + " → " + entry.destination,
    date: flightDate(entry),
    name: (entry.details?.member && names[entry.details.member]) || entry.history[0]?.pilot || "—",
    landings: entry.details ? String(landings(entry.details)) : "—",
    status: entry.status,
  }));
  return <>
    {notice && <p className="mx-6 mt-4 text-sm text-success" role="status">{notice}</p>}
    <RecordTable headingId="logbooks-heading" title="Aircraft Logbooks" itemName="logbook" itemPlural="logbooks"
      icon={BookOpen} rows={rows} columns={columns} defaultSort="date" newestFirst isLoading={false}
      comparators={{ date: (a, b) => compareFlightDates(a.entry, b.entry) }}
      addLabel={null} statusOptions={statuses} positiveStatus="Filled"
      emptyDescription="Schedule a flight for an aircraft with logbooks enabled. Each leg will appear here as pending."
      renderRowActions={({ entry, registration, route, date }) => {
        const label = editable(entry) ? entry.details ? "Continue" : "Fill logbook" : entry.request ? "Review" : "View";
        const Icon = editable(entry) ? FilePenLine : Eye;
        return (
          <RecordActionMenu name={`${registration} ${route} ${date}`}>
            <Dropdown.Item id="logbook" textValue={label} onAction={() => { setNotice(""); setDialog(entry); }}>
              <Icon aria-hidden size={14} />{label}
            </Dropdown.Item>
          </RecordActionMenu>
        );
      }} />
    {dialog && <LogbookDialog entry={dialog} names={names} close={message => {
      setDialog(undefined);
      if (message) setNotice(message);
    }} />}
  </>;
}

function FlightFields({ entry, names, values, files, setFiles }: ReceiptProps & { entry: Logbook; names: Names; values: Values }) {
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      <FormSelect name="member" label="Pilot flying at landing" options={entry.pilots} optionLabels={names}
        defaultValue={values.member && entry.pilots.includes(values.member) ? values.member : undefined} />
      <RecordDateField name="flown" label="Flight date (UTC)" initial={values.flown ?? entry.scheduled} />
    </div>
    <p className="text-muted">{entry.pilots.length ? "A pilot and at least one landing are required to close." :
      "You can save a draft. Assign an eligible pilot to this flight in Scheduling before closing."}</p>
    <div className="grid grid-cols-2 gap-3">
      {countKeys.map(key => <FormField key={key} label={activityFields[key]} name={key} type="number"
        min={0} step={1} defaultValue={String(values[key] ?? 0)} />)}
    </div>
    {entry.version > 0 && !entry.number ? <p className="text-muted">This historical entry tracks pilot activity only.</p> : <>
    <section className="grid gap-3 border-t border-separator pt-4">
      <h3 className="font-medium">Flight times (UTC)</h3>
      <p className="text-muted">Use 24-hour time. An earlier reading starts the next day.</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {clocks.map(key => <FormField key={key} name={key} label={key.toUpperCase()} placeholder="HH:MM" defaultValue={values[key]} />)}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <FormField label="Distance (NM)" type="number" name="distance" min={0} step={0.01} defaultValue={String(values.distance ?? "")} />
        {entry.apu && <>
          <FormField label="APU minutes" type="number" name="apu_minutes" min={0} step={1} defaultValue={String(values.apu_minutes ?? "")} />
          <FormField label="APU cycles" type="number" name="apu_cycles" min={0} step={1} defaultValue={String(values.apu_cycles ?? "")} />
        </>}
      </div>
    </section>
    <FuelFields entry={entry} values={values} files={files} setFiles={setFiles} />
    </>}
    <FormField label="Remarks" name="remark" defaultValue={values.remark} />
  </>;
}

function TripSheet({ entry, details, close }: { entry: Logbook; details: () => void; close: () => void }) {
  const [file] = useState(() => ({
    documentUrl: "/app/logbooks/aircraft/document/" + entry.revision,
    name: entry.registration + "-" + entry.number + "-v" + entry.version + ".pdf",
  }));
  return <Modal.Backdrop isOpen onOpenChange={open => { if (!open) close(); }}>
    <Modal.Container placement="center" scroll="inside" className="p-2 sm:p-6">
      <Modal.Dialog className="h-[90dvh] max-w-[960px] rounded-[13px] border border-border p-0">
        <Modal.CloseTrigger aria-label="Close logbook preview" />
        <Modal.Header className="flex-row flex-wrap items-center gap-2 border-b border-separator py-3 pr-14 pl-4">
          <div className="min-w-0 flex-1">
            <Modal.Heading className="text-sm">Aircraft Trip Logbook · {entry.number}</Modal.Heading>
            <p className="text-xs text-muted">{entry.registration} · {entry.origin} → {entry.destination} · {entry.status} v{entry.version}</p>
          </div>
          <Button size="sm" variant="outline" onPress={details}><Timeline aria-hidden size={15} />Details & history</Button>
        </Modal.Header>
        <PreviewContent file={file} />
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}

type Step = "view" | "fill" | "correct" | "review" | "void" | "reject";
const titles = { view: "Logbook details", fill: "Fill logbook", correct: "Correct logbook",
  review: "Review changes", void: "Void logbook?", reject: "Reject correction?" };

function LogbookDialog({ entry, names, close }: {
  entry: Logbook; names: Names; close: (message?: string) => void;
}) {
  const [showSheet, setShowSheet] = useState(!!entry.number && !entry.request);
  const [step, setStep] = useState<Step>(editable(entry) ? "fill" : "view");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [values, setValues] = useState<Values>(entry.details ?? {});
  const [files, setFiles] = useState<Receipt[]>(entry.details?.receipts ?? []);
  function read(form: HTMLFormElement) {
    const data = readLogbook(new FormData(form), entry);
    const retained = files.filter(file => "id" in file);
    if (retained.length) data.receipts = retained;
    return data;
  }
  const form = useRef<HTMLFormElement>(null);
  const { event_id, route_key, revision, request } = entry;
  const editing = step === "fill" || step === "correct";
  const correcting = entry.version > 0;
  const canCorrect = entry.write && !request && ["Filled", "Amended"].includes(entry.status);
  function go(next: Step) { setError(""); setStep(next); }
  async function save(operation: Operation, data: Values = {}) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const uploads = new FormData();
      for (const file of files) if (!("id" in file)) uploads.append("receipt", file);
      const message = await changeLogbook({ event_id, route_key, revision }, operation, data, reason, uploads);
      if (message) setError(message);
      else close(notices[operation]);
    } catch {
      setError("Unable to confirm this change. Reload the page to check the logbook.");
    } finally {
      setPending(false);
    }
  }
  function preview(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || pending) return;
    const data = read(event.currentTarget);
    const message = validateClose(data, new Date().toISOString().slice(0, 10), entry);
    if (message) return setError(message);
    if (correcting && files.every(file => "id" in file) && !Object.keys({ ...data, ...entry.details }).some(k =>
      !["flight_minutes", "block_minutes", "fuel_before", "fuel_correction", "fuel_used"].includes(k)
      && !(entry.details?.uplift_amount == null && entry.details?.uplift === data.uplift &&
        data.uplift_unit === entry.unit && ["uplift_amount", "uplift_unit"].includes(k)) && JSON.stringify(data[k as keyof Values]) !== JSON.stringify(entry.details?.[k as keyof Values])))
      return setError("Change at least one field before requesting a correction.");
    setValues(data);
    go("review");
  }
  function start(next: Step) { setReason(""); setFiles(entry.details?.receipts ?? []); setValues(entry.details ?? {}); go(next); }
  if (showSheet) return <TripSheet entry={entry} details={() => setShowSheet(false)} close={() => close()} />;
  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={value => { if (!value && !pending) close(); }}>
    <Modal.Container scroll="inside">
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-2xl">
        <Modal.Header className="gap-1">
          <Modal.Heading>{titles[step]}</Modal.Heading>
          <p className="text-sm">{entry.registration} · {entry.origin} → {entry.destination} · {entry.number ?? entry.status}</p>
          <p className="text-xs text-muted">
            {entry.history[0]?.action === "import" ? "Imported flight · " : "Scheduled for "}
            {formatRecordDate(entry.scheduled)} · {entry.timing}
          </p>
        </Modal.Header>
        <Form ref={form} onSubmit={preview} className="modal-form">
          <Modal.Body key={step}>
            <div inert={pending} className="grid gap-4 text-sm">
              {editing && <FlightFields entry={entry} names={names} values={values} files={files} setFiles={setFiles} />}
              {step === "view" && <>
                {request ? <>
                  <h3 className="font-medium">Correction awaiting approval</h3>
                  <p className="wrap-anywhere">{entry.history[0]?.name || request.actor} · {request.reason}</p>
                  <Review entry={entry} data={request.data} names={names} />
                </> : entry.details ? <>
                  <h3 className="font-medium">{entry.status} · Version {entry.version} · Fuel in {entry.unit}</h3>
                  <ValuesList data={entry.details} names={names} />
                </> : <p>This leg is pending. An authorized pilot or manager can fill it.</p>}
                <History entry={entry} names={names} />
              </>}
              {step === "review" && <>
                {correcting && <p className="wrap-anywhere">Reason · {reason}</p>}
                <Review entry={entry} data={{ ...values, ...timing(values) }} names={names} files={files} />
                <p>{correcting ? "Recorded values stay unchanged until approved." :
                  "Closing assigns a number. Further changes require an approved correction."}</p>
              </>}
              {step === "void" && <Review entry={entry} data={null} names={names} />}
              {["correct", "reject", "void"].includes(step) &&
                <FormField label="Reason" name="reason" value={reason} onChange={setReason} isRequired />}
            </div>
          </Modal.Body>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Modal.Footer>
            <Button size="sm" variant="outline" isDisabled={pending} onPress={() => {
              if (step === "review") go(correcting ? "correct" : "fill");
              else if (step === "view" || step === "fill") close();
              else go("view");
            }}>{step === "view" ? "Close" : step === "review" ? "Back" : "Cancel"}</Button>
            {step === "view" && entry.number && <Button size="sm" variant="secondary" onPress={() => setShowSheet(true)}>
              <FileText size={15} aria-hidden />Trip logbook
            </Button>}
            {step === "view" && canCorrect && <>
              {entry.manage && <Button size="sm" variant="danger-soft" onPress={() => start("void")}>Void logbook</Button>}
              <Button size="sm" onPress={() => start("correct")}>Correct logbook</Button>
            </>}
            {step === "view" && request && entry.manage && <>
              <Button size="sm" variant="outline" isDisabled={pending} onPress={() => start("reject")}>Reject</Button>
              <Button size="sm" isPending={pending} onPress={() => save("approve")}>Approve correction</Button>
            </>}
            {step === "fill" && <Button size="sm" variant="secondary" isPending={pending} onPress={() => {
              if (form.current?.reportValidity()) void save("draft", read(form.current));
            }}>Save draft</Button>}
            {editing && <Button size="sm" type="submit" isDisabled={pending}>Review changes</Button>}
            {step === "review" && <Button size="sm" isPending={pending} onPress={() => save(correcting ? "request" : "close", values)}>
              {correcting ? "Request correction" : "Close logbook"}
            </Button>}
            {(step === "reject" || step === "void") &&
              <Button size="sm" variant="danger" isPending={pending} isDisabled={!reason.trim()} onPress={() => save(step)}>
                {step === "void" ? "Confirm void" : "Reject correction"}
              </Button>}
          </Modal.Footer>
        </Form>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
