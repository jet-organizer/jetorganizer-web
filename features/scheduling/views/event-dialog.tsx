"use client";

import { Button, Form, Modal } from "@heroui/react";
import { Plane, UserRound, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { FormSelect } from "@/shared/ui/form-fields";
import { changeEvent } from "../models/actions";
import {
  itinerarySummary,
  format,
  maintenanceEnd,
  newLeg,
  remainingBytes,
  shift,
  validate,
  type Access,
  type Flight,
  type Maintenance,
  type Payload,
  type Target,
} from "../models/calendar";
import { Choices } from "./event-controls";
import { ConflictDetails } from "./conflict-details";
import { FlightFields } from "./flight-fields";
import { MaintenanceFields } from "./maintenance-fields";

type Props = { preview: boolean; access: Access; initial?: Target & Payload; date: string; preferred: string; close: () => void };
type Prompt = { title: string; body: ReactNode; action: string; accept: () => void; danger?: boolean };

export function EventDialog({ preview, access, initial, date, preferred, close }: Props) {
  const [plane, setPlane] = useState(initial?.plane ?? preferred);
  const aircraft = access.planes.find((p) => p.id === plane);
  const owners = [...new Set(access.planes.map((p) => p.owner))];
  const [owner, setOwner] = useState(aircraft?.owner ?? (owners.length === 1 ? owners[0] : "all"));
  const options = access.planes.filter((p) => owner === "all" || p.owner === owner);
  const [kind, setKind] = useState<Payload["kind"]>(initial?.kind ?? "Flight");
  const [flight, setFlight] = useState<Flight>(() =>
    initial?.kind === "Flight"
      ? initial.details
      : { trip: "Round trip", crew: [], legs: [newLeg(date), newLeg(shift(date, 2))] },
  );
  const [work, setWork] = useState<Maintenance>(() =>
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
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [pending, setPending] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const payload: Payload =
    kind === "Flight"
      ? { kind, details: flight }
      : { kind, details: { ...work, before: work.before || "0", after: work.after || "0" } };
  const remaining = remainingBytes(payload);
  const [baseline] = useState(() => JSON.stringify({ plane, owner, kind, flight, work }));
  const end = maintenanceEnd(work);
  const summary =
    kind === "Flight"
      ? [flight.legs.length === 1 ? "1 leg" : `${flight.legs.length} legs`, itinerarySummary(flight.legs), "UTC"]
          .filter(Boolean)
          .join(" · ")
      : end
        ? `${format(work.start)} – ${format(end)}`
        : "Maintenance";
  function requestClose() {
    if (pending || prompt) return;
    if (JSON.stringify({ plane, owner, kind, flight, work }) === baseline) return close();
    setPrompt({
      title: "Discard changes?",
      body: "Your unsaved changes will be lost.",
      action: "Discard changes",
      danger: true,
      accept: close,
    });
  }
  function chooseAircraft(nextOwner: string, nextPlane: string) {
    if (nextPlane === plane && plane) {
      setOwner(nextOwner);
      return;
    }
    const next = access.planes.find((p) => p.id === nextPlane);
    const differentOwner = (aircraft?.owner ?? owner) !== (next?.owner ?? nextOwner);
    function apply() {
      setOwner(nextOwner);
      setPlane(nextPlane);
      setFlight({
        ...flight,
        crew: flight.crew.filter((id) =>
          access.crew.some((c) => c.id === id && (!c.owner || c.owner === next?.owner)),
        ),
      });
      setError("");
    }
    if (differentOwner && (flight.legs.some((l) => l.passengers.length) || work.files.length)) {
      setPrompt({
        title: "Change aircraft owner?",
        body: "The current draft includes passengers or files. Review them before saving for a different owner. Only eligible crew members will remain selected.",
        action: "Change owner",
        accept: apply,
      });
    } else apply();
  }
  async function submit(mode: "save" | "delete" | "overlap" = "save") {
    if (preview || pending || !plane) return;
    setError("");
    if (mode === "save") {
      setAttempted(true);
      const problem = validate(payload);
      if (problem || remaining < 0) {
        requestAnimationFrame(() =>
          form.current?.querySelector<HTMLElement>("[data-event-error]")?.scrollIntoView({ block: "center" }),
        );
        return;
      }
    }
    setPending(true);
    try {
      const target = initial ? { id: initial.id, revision: initial.revision, plane } : null;
      const result = await changeEvent(plane, target, mode === "delete" ? null : payload, mode === "overlap");
      if (!result) close();
      else if (typeof result === "string") setError(result);
      else
        setPrompt({
          title: "Scheduling conflict",
          action: "Save anyway",
          accept: () => void submit("overlap"),
          body: (
            <ConflictDetails
              plane={plane}
              registration={aircraft?.registration}
              id={initial?.id}
              kind={kind}
              start={result.start}
              end={result.end}
              initial={result.conflicts}
            />
          ),
        });
    } catch {
      setError("Unable to save this event. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <Modal.Backdrop
        isOpen
        isDismissable={!pending && !prompt}
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <Modal.Container scroll="inside" className="max-sm:p-0">
          <Modal.Dialog className="gap-4 rounded-[13px] border border-border p-5 max-sm:h-full max-sm:max-w-none max-sm:rounded-none max-sm:p-4 sm:max-w-[840px]">
            <Modal.Header className="flex-row flex-wrap items-center justify-between gap-2">
              <Modal.Heading className="text-lg">
                {initial ? "Edit " + kind.toLowerCase() : "Add event"}
              </Modal.Heading>
              <div className="flex items-center gap-2" inert={pending}>
                {!initial && access.isAccount && (
                  <Choices
                    label="Event type"
                    options={["Flight", "Maintenance"] as const}
                    value={kind}
                    change={(v) => {
                      setKind(v);
                      setAttempted(false);
                      setError("");
                    }}
                  />
                )}
                <Button isIconOnly size="sm" variant="ghost" aria-label="Close event" onPress={requestClose}>
                  <X size={16} />
                </Button>
              </div>
            </Modal.Header>
            <Form
              ref={form}
              className="flex min-h-0 flex-col gap-3 max-sm:flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (!prompt) void submit();
              }}
            >
              <Modal.Body className="flex flex-col gap-3 text-foreground">
                <div className="grid min-w-0 gap-3 pb-1" inert={pending}>
                  {initial ? (
                    <p className="text-sm text-muted">
                      {aircraft?.registration} · {aircraft?.type} · {aircraft?.ownerName}
                    </p>
                  ) : (
                    <div className={access.isAccount ? "grid gap-3 sm:grid-cols-2" : "grid"}>
                      {access.isAccount && (
                        <FormSelect
                          label="Aircraft owner"
                          icon={UserRound}
                          options={["all", ...owners]}
                          optionLabels={{
                            all: "All owners",
                            ...Object.fromEntries(access.planes.map((p) => [p.owner, p.ownerName])),
                          }}
                          value={owner}
                          onChange={(v) => {
                            const key = String(v);
                            if (key === owner) return;
                            const matches = access.planes.filter((p) => key === "all" || p.owner === key);
                            chooseAircraft(key, matches.length === 1 ? matches[0].id : "");
                          }}
                        />
                      )}
                      <FormSelect
                        label="Aircraft"
                        icon={Plane}
                        options={options.map((p) => p.id)}
                        optionLabels={Object.fromEntries(
                          options.map((p) => [p.id, p.registration + " · " + p.type]),
                        )}
                        value={plane || null}
                        isRequired
                        onChange={(v) => {
                          if (v && v !== plane) chooseAircraft(owner, String(v));
                        }}
                      />
                    </div>
                  )}
                  {kind === "Flight" ? (
                    <FlightFields
                      plane={plane}
                      preview={preview}
                      flight={flight}
                      attempted={attempted}
                      crew={access.crew.filter((c) => !c.owner || c.owner === aircraft?.owner)}
                      change={(next) => {
                        setFlight(next);
                        setError("");
                      }}
                      confirm={(body, accept) =>
                        setPrompt({ title: "Change itinerary?", body, action: "Continue", accept, danger: true })
                      }
                    />
                  ) : (
                    <MaintenanceFields
                      value={work}
                      attempted={attempted}
                      change={(next) => {
                        setWork(next);
                        setError("");
                      }}
                    />
                  )}
                </div>
              </Modal.Body>
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <Modal.Footer className="flex-wrap items-center border-t border-separator pt-3 max-sm:gap-1.5">
                <div className="me-auto grid min-w-0 gap-0.5 max-sm:basis-full sm:flex-1">
                  <span className="truncate text-xs font-medium" title={summary}>
                    {aircraft && aircraft.registration + " · "}
                    {summary}
                  </span>
                  {preview && <span className="text-xs text-muted">Preview only · Changes won’t be saved.</span>}
                  {remaining < 0 ? (
                    <span role="alert" className="text-xs text-danger">
                      Event size limit exceeded. Remove attachments.
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted">
                      Approx. {Math.floor((remaining * 0.75) / 1024)} KB available for attachments
                    </span>
                  )}
                </div>
                {initial && !preview && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger max-sm:me-auto"
                    isDisabled={pending}
                    onPress={() =>
                      setPrompt({
                        title: `Delete ${kind.toLowerCase()}?`,
                        action: "Confirm deletion",
                        danger: true,
                        body: `Permanently delete ${kind === "Flight" ? "the entire flight, including all legs and related details" : work.title} for ${aircraft?.registration}? This cannot be undone.`,
                        accept: () => void submit("delete"),
                      })
                    }
                  >
                    Delete<span className="max-sm:hidden">{kind.toLowerCase()}</span>
                  </Button>
                )}
                <Button size="sm" variant="outline" isDisabled={pending} onPress={requestClose}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  type="submit"
                  formNoValidate
                  isPending={pending}
                  isDisabled={preview || !plane || remaining < 0}
                >
                  {initial ? "Save changes" : "Create " + kind.toLowerCase()}
                </Button>
              </Modal.Footer>
            </Form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
      {prompt && (
        <Modal.Backdrop
          isOpen
          onOpenChange={(open) => {
            if (!open) setPrompt(null);
          }}
        >
          <Modal.Container scroll="inside">
            <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
              <Modal.Header>
                <Modal.Heading>{prompt.title}</Modal.Heading>
              </Modal.Header>
              <Modal.Body>{prompt.body}</Modal.Body>
              <Modal.Footer>
                <Button size="sm" variant="outline" onPress={() => setPrompt(null)}>
                  Back
                </Button>
                <Button
                  size="sm"
                  variant={prompt.danger ? "danger" : "primary"}
                  onPress={() => {
                    setPrompt(null);
                    prompt.accept();
                  }}
                >
                  {prompt.action}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      )}
    </>
  );
}
