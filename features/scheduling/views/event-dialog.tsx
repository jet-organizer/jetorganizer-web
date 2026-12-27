"use client";

import { Button, Checkbox, Form, Modal } from "@heroui/react";
import { useState } from "react";
import { AirportSearch } from "@/features/aircraft/views/home-base-search";
import { airportLabel } from "@/features/aircraft/models/airport";
import { FormField, FormSelect } from "@/shared/ui/form-fields";
import { RecordDateField } from "@/shared/ui/record-date-field";
import { changeEvent } from "../models/actions";
import {
  format,
  mirror,
  newLeg,
  payloadSizeError,
  shift,
  validDate,
  type Access,
  type Flight,
  type Leg,
  type Maintenance,
  type Payload,
  type Target,
} from "../models/calendar";
import { Attachments } from "./attachments";
import { LegDetails } from "./leg-details";

const grid = "grid gap-3 sm:grid-cols-2";
const times = Array.from(
  { length: 96 },
  (_, i) => String(Math.floor(i / 4)).padStart(2, "0") + ":" + ["00", "15", "30", "45"][i % 4],
);

function MaintenanceFields({ value: m, change }: { value: Maintenance; change: (m: Maintenance) => void }) {
  const [reset, setReset] = useState(0);
  const update = (patch: Partial<Maintenance>) => change({ ...m, ...patch });
  const end =
    validDate(m.start) && Number.isInteger(+m.days) && +m.days > 0 && +m.days < 3652059
      ? shift(m.start, +m.days)
      : "";
  return (
    <>
      <div className={grid}>
        <FormField label="Title" value={m.title} onChange={(title) => update({ title })} isRequired />
        <FormField label="MRO" value={m.mro} onChange={(mro) => update({ mro })} />
        <AirportSearch
          label="Maintenance location"
          initial={m.location}
          onChange={(location) => update({ location })}
        />
        <FormField label="Detail" value={m.detail} onChange={(detail) => update({ detail })} />
        <RecordDateField
          key={reset}
          name="start"
          label="Start date"
          initial={m.start}
          required
          onChange={(start) => update({ start })}
        />
        <FormField
          label="Work scope (days)"
          type="number"
          min={1}
          step={1}
          value={m.days}
          onChange={(days) => update({ days })}
          isRequired
        />
        <FormField
          label="Window days before"
          type="number"
          min={0}
          step={1}
          value={m.before}
          onChange={(before) => update({ before })}
        />
        <FormField
          label="Window days after"
          type="number"
          min={0}
          step={1}
          value={m.after}
          onChange={(after) => update({ after })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Button
          variant="ghost"
          size="sm"
          onPress={() => {
            update({ start: new Date().toISOString().slice(0, 10) });
            setReset((n) => n + 1);
          }}
        >
          Start today
        </Button>
        <span>Estimated end date · {validDate(end) ? format(end) : "—"}</span>
        <Button variant="ghost" size="sm" onPress={() => update({ before: "0", after: "0" })}>
          Clear window days
        </Button>
      </div>
      <Attachments files={m.files} change={(files) => update({ files })} />
    </>
  );
}

function FlightFields({
  flight,
  plane,
  crew,
  change,
}: {
  flight: Flight;
  plane: string;
  crew: Access["crew"];
  change: (flight: Flight) => void;
}) {
  const { trip, legs } = flight;
  function update(i: number, leg: Leg) {
    change(mirror({ ...flight, legs: legs.map((value, j) => (i === j ? leg : value)) }));
  }
  return (
    <>
      <FormSelect
        label="Trip type"
        options={["Round trip", "One way", "Multi-leg"]}
        value={trip}
        onChange={(value) => {
          const type = String(value);
          if (type === trip) return;
          change(
            mirror({
              ...flight,
              trip: type,
              legs:
                type === "One way"
                  ? [legs[0]]
                  : [legs[0], legs[1] ?? { ...newLeg(legs[0].date), from: legs[0].to }],
            }),
          );
        }}
      />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Crew members</legend>
        {!crew.length && <span className="text-sm text-muted">No available crew members.</span>}
        {crew.map((c) => (
          <Checkbox
            key={c.id}
            isSelected={flight.crew.includes(c.id)}
            onChange={(selected) =>
              change({
                ...flight,
                crew: selected ? [...flight.crew, c.id] : flight.crew.filter((id) => id !== c.id),
              })
            }
          >
            <Checkbox.Content className="gap-2 text-sm">
              <Checkbox.Control>
                <Checkbox.Indicator />
              </Checkbox.Control>
              {c.name} · {c.roles.join(", ")}
            </Checkbox.Content>
          </Checkbox>
        ))}
        {flight.crew.some((id) => !crew.some((c) => c.id === id)) && (
          <p className="text-xs text-muted">Existing assignments outside your crew list will be preserved.</p>
        )}
      </fieldset>
      {legs.map((leg, i) => {
        const reversed = trip === "Round trip" && i === 1;
        return (
          <section key={i} className="grid min-w-0 gap-3 rounded-[9px] border border-border p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium">
                Leg {i + 1}
                {reversed ? " · Return" : ""}
              </h3>
              {trip === "Multi-leg" && legs.length > 2 && i === legs.length - 1 && (
                <Button size="sm" variant="ghost" onPress={() => change({ ...flight, legs: legs.slice(0, -1) })}>
                  Remove leg
                </Button>
              )}
            </div>
            <div className={grid}>
              {(["from", "to"] as const).map((field) => {
                const label = field === "from" ? "From" : "To";
                const airport = leg[field];
                return reversed ? (
                  <FormField key={field} label={label} value={airport ? airportLabel(airport) : ""} isReadOnly />
                ) : (
                  <AirportSearch
                    key={field}
                    label={label}
                    initial={airport}
                    onChange={(value) => update(i, { ...leg, [field]: value })}
                  />
                );
              })}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormSelect
                label="Reference"
                options={["Departure", "Arrival"]}
                value={leg.reference}
                onChange={(key) => update(i, { ...leg, reference: String(key) })}
              />
              <RecordDateField
                label="Date"
                name={"date" + i}
                initial={leg.date}
                required
                onChange={(date) => update(i, { ...leg, date })}
              />
              <FormSelect
                label="Time (UTC)"
                options={times}
                value={leg.time}
                onChange={(key) => update(i, { ...leg, time: String(key) })}
              />
            </div>
            <LegDetails plane={plane} index={i} leg={leg} change={(leg) => update(i, leg)} />
          </section>
        );
      })}
      {trip === "Multi-leg" && legs.length < 10 && (
        <Button
          size="sm"
          variant="outline"
          onPress={() => {
            const prior = legs[legs.length - 1];
            change({ ...flight, legs: [...legs, { ...newLeg(prior.date), from: prior.to, time: prior.time }] });
          }}
        >
          Add leg
        </Button>
      )}
    </>
  );
}

type Props = { access: Access; initial?: Target & Payload; date: string; preferred: string; close: () => void };

export function EventDialog({ access, initial, date, preferred, close }: Props) {
  const [plane, setPlane] = useState(initial?.plane ?? preferred);
  const aircraft = access.planes.find((p) => p.id === plane);
  const [owner, setOwner] = useState(aircraft?.owner ?? "all");
  const options = access.planes.filter((p) => owner === "all" || p.owner === owner);
  const [kind, setKind] = useState<Payload["kind"]>(initial?.kind ?? "Flight");
  const [flight, setFlight] = useState<Flight>(
    initial?.kind === "Flight"
      ? initial.details
      : { trip: "Round trip", crew: [], legs: [newLeg(date), newLeg(shift(date, 2))] },
  );
  const [work, setWork] = useState<Maintenance>(
    initial?.kind === "Maintenance"
      ? initial.details
      : {
          title: "",
          mro: "",
          detail: "",
          location: null,
          files: [],
          start: date,
          days: "1",
          before: "0",
          after: "0",
        },
  );
  const [confirm, setConfirm] = useState<"delete" | "overlap" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const deleting = confirm === "delete";
  async function submit() {
    if (pending || !plane) return;
    setError("");
    setPending(true);
    try {
      const payload: Payload =
        kind === "Flight"
          ? { kind, details: flight }
          : { kind, details: { ...work, before: work.before || "0", after: work.after || "0" } };
      const sizeError = !deleting && payloadSizeError(payload);
      if (sizeError) {
        setError(sizeError);
        return;
      }
      const target = initial ? { id: initial.id, revision: initial.revision, plane } : null;
      const message = await changeEvent(plane, target, deleting ? null : payload, confirm === "overlap");
      if (message === "overlap") setConfirm("overlap");
      else if (message) setError(message);
      else close();
    } catch {
      setError("Unable to save this event. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal.Backdrop
      isOpen
      isDismissable={!pending}
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <Modal.Container>
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-2xl">
          <Modal.Header>
            <Modal.Heading>
              {deleting
                ? "Delete " + kind.toLowerCase() + "?"
                : confirm
                  ? "Scheduling conflict"
                  : initial
                    ? "Edit " + kind.toLowerCase()
                    : "Add event"}
            </Modal.Heading>
          </Modal.Header>
          <Form
            className="flex min-h-0 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Modal.Body className="gap-4">
              {confirm ? (
                <p className="text-sm">
                  {deleting
                    ? "Permanently delete " +
                      (kind === "Flight"
                        ? "the entire flight, including all legs and related details"
                        : work.title) +
                      " for " +
                      aircraft?.registration +
                      "? This cannot be undone."
                    : "Maintenance overlaps another event for " +
                      aircraft?.registration +
                      ". Save this schedule anyway?"}
                </p>
              ) : (
                <>
                  {!initial && access.isAccount && (
                    <FormSelect
                      label="Event type"
                      options={["Flight", "Maintenance"]}
                      value={kind}
                      onChange={(v) => setKind(v as Payload["kind"])}
                    />
                  )}
                  {initial ? (
                    <p className="text-sm text-muted">
                      {aircraft?.registration} · {aircraft?.type} · {aircraft?.ownerName}
                    </p>
                  ) : (
                    <div className={grid}>
                      {access.isAccount && (
                        <FormSelect
                          label="Aircraft owner"
                          options={["all", ...new Set(access.planes.map((p) => p.owner))]}
                          optionLabels={{
                            all: "All owners",
                            ...Object.fromEntries(access.planes.map((p) => [p.owner, p.ownerName])),
                          }}
                          value={owner}
                          onChange={(v) => {
                            setOwner(String(v));
                            setPlane("");
                            setFlight({ ...flight, crew: [] });
                          }}
                        />
                      )}
                      <FormSelect
                        label="Aircraft"
                        options={options.map((p) => p.id)}
                        optionLabels={Object.fromEntries(
                          options.map((p) => [p.id, p.registration + " · " + p.type]),
                        )}
                        value={plane || null}
                        isRequired
                        onChange={(v) => {
                          setPlane(String(v));
                          setFlight({ ...flight, crew: [] });
                        }}
                      />
                    </div>
                  )}
                  {kind === "Flight" ? (
                    <FlightFields
                      plane={plane}
                      flight={flight}
                      crew={access.crew.filter((c) => !c.owner || c.owner === aircraft?.owner)}
                      change={setFlight}
                    />
                  ) : (
                    <MaintenanceFields value={work} change={setWork} />
                  )}
                </>
              )}
            </Modal.Body>
            {error && (
              <p role="alert" className="px-5 text-sm text-danger">
                {error}
              </p>
            )}
            <Modal.Footer className="flex-wrap">
              {initial && !confirm && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="me-auto text-danger"
                  isDisabled={pending}
                  onPress={() => {
                    setError("");
                    setConfirm("delete");
                  }}
                >
                  Delete {kind.toLowerCase()}
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                isDisabled={pending}
                onPress={() => {
                  if (confirm) {
                    setError("");
                    setConfirm(null);
                  } else close();
                }}
              >
                {confirm ? "Back" : "Cancel"}
              </Button>
              <Button
                size="sm"
                variant={deleting ? "danger" : "primary"}
                type="submit"
                isPending={pending}
                isDisabled={!plane}
              >
                {deleting
                  ? "Confirm deletion"
                  : confirm
                    ? "Save anyway"
                    : initial
                      ? "Save changes"
                      : "Create " + kind.toLowerCase()}
              </Button>
            </Modal.Footer>
          </Form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
