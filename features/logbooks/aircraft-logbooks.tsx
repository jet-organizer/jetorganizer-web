"use client";

import { Button, Form, Modal } from "@heroui/react";
import { BookOpen, CalendarDays, CircleCheck, Clock, ListFilter, Plane, PlaneLanding, Radio, Route, UserRound } from "lucide-react";
import { useState, type SyntheticEvent } from "react";
import { activityFields, countKeys } from "@/features/users/models/pilot-activity";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { formatRecordDate, RecordTable, RecordTableActions } from "@/shared/ui/record-table";
import { changeLogbook } from "./actions";
import type { Logbook, Operation } from "./logbooks";

const columns = [
  { id: "registration", label: "Aircraft", icon: Plane, isRowHeader: true },
  { id: "route", label: "Route", icon: Route },
  { id: "date", label: "Date (UTC)", icon: CalendarDays, format: formatRecordDate },
  { id: "timing", label: "Scheduled time", icon: Clock },
  { id: "name", label: "Pilot flying", icon: UserRound },
  { id: "landings", label: "Landings", icon: PlaneLanding },
  { id: "status", label: "Status", icon: Radio },
] as const;
const statuses = [
  { label: "All statuses", icon: ListFilter },
  { label: "Pending", icon: Clock },
  { label: "Completed", icon: CircleCheck },
];
type Dialog = { entry: Logbook; operation: Operation | "view" };

export function AircraftLogbooks({ entries, names }: { entries: Logbook[]; names: Record<string, string> }) {
  const [dialog, setDialog] = useState<Dialog>();
  const [notice, setNotice] = useState("");
  const rows = entries.map(entry => ({
    entry, id: entry.event_id + "/" + entry.route_key, registration: entry.registration,
    timing: entry.timing, route: entry.origin + " → " + entry.destination, date: entry.flown ?? entry.scheduled,
    name: entry.pilot || (entry.member && names[entry.member]) || "—",
    landings: entry.flown ? String(Number(entry.landing_day) + Number(entry.landing_night)) : "—",
    status: entry.flown ? "Completed" : "Pending",
  }));
  function open(entry: Logbook, operation: Dialog["operation"]) {
    setNotice("");
    setDialog({ entry, operation });
  }
  return <>
    {notice && <p className="mx-6 mt-4 text-sm text-success" role="status">{notice}</p>}
    <RecordTable headingId="logbooks-heading" title="Aircraft Logbooks" itemName="logbook" itemPlural="logbooks"
      icon={BookOpen} rows={rows} columns={columns} defaultSort="date" newestFirst isLoading={false}
      addLabel={null} statusOptions={statuses} positiveStatus="Completed"
      emptyDescription="Schedule a flight for an aircraft with logbooks enabled. Each leg will appear here as pending."
      renderRowActions={({ entry, registration, route, date }) => {
        const name = registration + " " + route + " " + date;
        if (!entry.member && entry.pilots.length)
          return <Button size="sm" variant="outline" aria-label={"Fill logbook for " + name} onPress={() => open(entry, "create")}>Fill logbook</Button>;
        const editable = entry.member && entry.pilots.includes(entry.member);
        return <RecordTableActions name={name} readOnly={!editable} onView={() => open(entry, "view")}
          onEdit={() => open(entry, "edit")} onDelete={() => open(entry, "delete")} />;
      }} />
    {dialog && <LogbookDialog {...dialog} names={names} close={message => {
      setDialog(undefined);
      if (message) setNotice(message);
    }} />}
  </>;
}

function LogbookDialog({ entry, operation, names, close }: Dialog & {
  names: Record<string, string>; close: (message?: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const title = { create: "Fill logbook", edit: "Edit logbook", delete: "Delete logbook?", view: "Logbook details" };
  const { event_id, route_key, revision } = entry;
  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || operation === "view") return;
    setPending(true);
    setError("");
    try {
      const message = await changeLogbook({ event_id, route_key, revision }, operation, new FormData(event.currentTarget));
      if (message) setError(message);
      else close(operation === "delete" ? "Logbook deleted. Pilot activity updated." : "Logbook saved. Pilot activity updated.");
    } catch {
      setError("Unable to confirm this change. Reload the page to check the logbook.");
    } finally {
      setPending(false);
    }
  }
  return <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={value => { if (!value && !pending) close(); }}>
    <Modal.Container scroll="inside">
      <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-lg">
        <Modal.Header>
          <Modal.Heading>{title[operation]}</Modal.Heading>
          <p className="text-sm text-muted">{entry.registration} · {entry.aircraft_type} · {entry.origin} → {entry.destination}</p>
          <p className="text-xs text-muted">Scheduled for {formatRecordDate(entry.scheduled)} · {entry.timing}</p>
        </Modal.Header>
        <Form onSubmit={submit} className="flex min-h-0 flex-col">
          <Modal.Body>
            <div inert={pending} className="grid gap-4 text-sm">
              {operation === "delete" ? (
                <p>This removes the completed activity from the pilot’s history and updates landing currency. The scheduled flight will remain unchanged.</p>
              ) : operation === "view" ? (
                entry.flown ? <>
                  <p>{entry.pilot || (entry.member && names[entry.member]) || "Pilot flying"} · {formatRecordDate(entry.flown)} UTC</p>
                  {countKeys.map(key => <p key={key}>{activityFields[key]} · {entry[key]}</p>)}
                </> : <p>Pending. A manager with access to an assigned pilot can record this leg after the flight.</p>
              ) : <>
                <FormSelect name="member" label="Pilot flying at landing" options={entry.pilots} optionLabels={names}
                  defaultValue={entry.member ?? undefined} isRequired />
                <RecordDateField name="flown" label="Activity date (UTC)" initial={entry.flown ?? entry.scheduled} required />
                <p className="text-muted">Enter only this pilot’s completed activity for this leg. Saving updates pilot history and landing currency.</p>
                <div className="grid grid-cols-2 gap-3">
                  {countKeys.map(key => <FormField key={key} label={activityFields[key]} name={key} type="number"
                    min={0} step={1} isRequired defaultValue={String(entry[key] ?? 0)} />)}
                </div>
              </>}
              {error && <p role="alert" className="text-danger">{error}</p>}
            </div>
          </Modal.Body>
          <Modal.Footer>
            <Button size="sm" variant="outline" isDisabled={pending} onPress={() => close()}>{operation === "view" ? "Close" : "Cancel"}</Button>
            {operation !== "view" && <Button size="sm" type="submit" isPending={pending} variant={operation === "delete" ? "danger" : "primary"}>
              {operation === "delete" ? "Delete logbook" : "Save logbook"}
            </Button>}
          </Modal.Footer>
        </Form>
      </Modal.Dialog>
    </Modal.Container>
  </Modal.Backdrop>;
}
