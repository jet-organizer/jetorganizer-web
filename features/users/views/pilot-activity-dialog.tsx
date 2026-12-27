import { Button, Form, Modal, Spinner } from "@heroui/react";
import { Plus } from "lucide-react";
import { useEffect, useState, type SyntheticEvent } from "react";
import { AircraftTypeSearch } from "@/features/aircraft/views/aircraft-type-search";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { formatRecordDate, RecordTableActions } from "@/shared/ui/record-table";
import { manageActivity } from "../models/actions";
import type { Profile } from "../models/directory";
import { activityFields, countKeys, readActivity, type ActivityRecord } from "../models/pilot-activity";

type Mode = { action: "list" | "create"; row?: never } | { action: "edit" | "delete"; row: ActivityRecord };
const sources = { internal: "Account", external: "External" };
const sourceLabels = { ...sources, logbook: "Aircraft logbook" };
const unavailable = "Unable to reach pilot activity. Reopen this window to refresh the records.";

export function PilotActivityDialog({ pilot, catalog, close }: { pilot: Profile; catalog: string[]; close: () => void }) {
  const [rows, setRows] = useState<ActivityRecord[]>();
  const [{ action, row }, setMode] = useState<Mode>({ action: "list" });
  const [type, setType] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  useEffect(() => {
    let active = true;
    manageActivity(pilot.id, "list").then(result => {
      if (!active) return;
      if ("error" in result) setError(result.error);
      else setRows(result.rows);
    }).catch(() => { if (active) setError(unavailable); });
    return () => { active = false; };
  }, [pilot.id]);

  function open(mode: Mode) {
    setError("");
    setNotice("");
    setType(mode.row?.aircraft_type ?? "");
    setMode(mode);
  }

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || action === "list") return;
    const form = new FormData(event.currentTarget);
    if (action !== "delete") {
      form.set("type", type);
      const input = readActivity(form, today);
      if ("error" in input) return setError(input.error);
    }
    setPending(true);
    setError("");
    try {
      const result = await manageActivity(pilot.id, action, row && { id: row.id, revision: row.revision }, form);
      if ("error" in result) return setError(result.error);
      setRows(result.rows);
      open({ action: "list" });
      setNotice(action === "delete" ? "Activity deleted." : "Activity saved.");
    } catch {
      setError(unavailable);
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={value => { if (!value && !pending) close(); }}>
      <Modal.Container scroll="inside">
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-xl">
          <Modal.Header>
            <Modal.Heading>{action === "list" ? "Pilot activity" : action === "create" ? "Add activity" :
              action === "edit" ? "Edit activity" : "Delete activity?"}</Modal.Heading>
            <p className="text-sm text-muted wrap-anywhere">{pilot.name} · {pilot.organization}</p>
          </Modal.Header>
          <Form key={action} onSubmit={submit} className="flex min-h-0 flex-col">
            <Modal.Body>
              <div className="grid gap-3 text-sm" inert={pending}>
                {action === "list" ? (
                  <>
                    {notice && <p role="status" className="text-success">{notice}</p>}
                    {!rows && !error && <Spinner aria-label="Loading activity" />}
                    {rows && !rows.length && <p className="text-muted">No activity recorded. Add completed takeoffs and landings to check landing currency in Scheduling.</p>}
                    {rows?.map(item => (
                      <div key={item.id} className="flex items-center justify-between gap-2 border-b border-separator pb-3">
                        <div>
                          <p className="font-medium">{formatRecordDate(item.flown)} · {item.aircraft_type} · {sourceLabels[item.source]}{item.source === "logbook" && " · " + item.registration}</p>
                          <p className="text-xs text-muted">Takeoffs · {item.takeoff_day} day, {item.takeoff_night} night</p>
                          <p className="text-xs text-muted">Landings · {item.landing_day} day, {item.landing_night} night</p>
                        </div>
                        {item.source === "logbook" ? (
                          <p className="text-xs text-muted">Managed in Aircraft Logbooks</p>
                        ) : (
                          <RecordTableActions name={item.aircraft_type + " " + item.flown + " " + item.source}
                            onEdit={() => open({ action: "edit", row: item })} onDelete={() => open({ action: "delete", row: item })} />
                        )}
                      </div>
                    ))}
                  </>
                ) : action === "delete" && row ? (
                  <p>Delete the {sourceLabels[row.source].toLowerCase()} totals for {row.aircraft_type} on {formatRecordDate(row.flown)}?
                    This changes landing currency checks and cannot be undone.</p>
                ) : (
                  <>
                    <p className="text-muted">Enter completed activity once per UTC date, aircraft type and source. Use External for flights outside this account.</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <RecordDateField name="flown" label="Activity date (UTC)" initial={row?.flown ?? today} required />
                      <FormSelect name="source" label="Source" options={Object.keys(sources)} optionLabels={sources}
                        defaultValue={row?.source ?? "internal"} isRequired />
                    </div>
                    <AircraftTypeSearch aircraftTypes={catalog} suggestions={pilot.ratings} query={type} onQueryChange={setType} />
                    <div className="grid grid-cols-2 gap-3">
                      {countKeys.map(key => <FormField key={key} label={activityFields[key]} name={key} type="number"
                        min={0} step={1} isRequired defaultValue={String(row?.[key] ?? 0)} />)}
                    </div>
                  </>
                )}
                {error && <p role="alert" className="text-danger">{error}</p>}
              </div>
            </Modal.Body>
            <Modal.Footer>
              {action === "list" ? (
                <>
                  <Button size="sm" variant="outline" onPress={close}>Close</Button>
                  <Button size="sm" isDisabled={!rows} onPress={() => open({ action: "create" })}><Plus size={15} />Add activity</Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="outline" isDisabled={pending} onPress={() => open({ action: "list" })}>Cancel</Button>
                  <Button size="sm" type="submit" isPending={pending} variant={action === "delete" ? "danger" : "primary"}>
                    {action === "delete" ? "Delete activity" : "Save activity"}
                  </Button>
                </>
              )}
            </Modal.Footer>
          </Form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
