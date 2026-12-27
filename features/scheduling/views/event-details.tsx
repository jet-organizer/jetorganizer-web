import { Button, Modal, Sheet, Spinner, Surface } from "@heroui/react";
import { Pencil, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RecordTableActions } from "@/shared/ui/record-table";
import { changeEvent } from "../models/actions";
import type { Access, CalendarItem, Payload, Plane, Target } from "../models/calendar";
import { FlightDetails, type Segment } from "./flight-details";
import { MaintenanceDetails } from "./maintenance-details";

export type SelectedEvent = {
  item: CalendarItem;
  event?: Target & Payload;
  failed?: boolean;
};

type Props = {
  selection: SelectedEvent;
  aircraft: Plane;
  access: Access;
  preview: boolean;
  today: string;
  close: () => void;
  edit: (event: Target & Payload, leg: number) => void;
  retry: () => void;
};

const compact = "(max-width: 1023px)";
function subscribe(update: () => void) {
  const query = window.matchMedia(compact);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

function DeleteEvent({
  event,
  registration,
  cancel,
  done,
}: {
  event: Target & Payload;
  registration: string;
  cancel: () => void;
  done: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    if (pending) return;
    setPending(true);
    const { id, plane, revision } = event;
    try {
      const result = await changeEvent(plane, { id, plane, revision }, null, false);
      if (!result) return done();
      setError(typeof result === "string" ? result : "Unable to delete this event.");
    } catch {
      setError("Unable to delete this event. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal.Backdrop
      isOpen
      isDismissable={!pending}
      onOpenChange={(open) => {
        if (!open && !pending) cancel();
      }}
    >
      <Modal.Container>
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
          <Modal.Header>
            <Modal.Heading>Delete {event.kind.toLowerCase()}?</Modal.Heading>
          </Modal.Header>
          <Modal.Body>
            <p>
              Permanently delete{" "}
              {event.kind === "Flight"
                ? "the entire flight, including all legs and related details"
                : event.details.title}{" "}
              for {registration}? This cannot be undone.
            </p>
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
          </Modal.Body>
          <Modal.Footer>
            <Button size="sm" variant="outline" isDisabled={pending} onPress={cancel}>
              Cancel
            </Button>
            <Button size="sm" variant="danger" isPending={pending} onPress={remove}>
              Confirm deletion
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

export function EventDetails({ selection, aircraft, access, preview, today, close, edit, retry }: Props) {
  const mobile = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(compact).matches,
    () => false,
  );
  const { item, event, failed } = selection;
  const { entry } = item;
  const summaryOnly = entry.kind === "Maintenance" && !access.isAccount;
  const [choice, setChoice] = useState<{ item: CalendarItem; segment: Segment }>();
  const selected =
    choice?.item === item ? choice.segment : { index: item.legIndex ?? 0, stay: item.category === "Location" };
  const [deleting, setDeleting] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!mobile) closeButton.current?.focus({ preventScroll: true });
  }, [mobile]);

  const onEdit = event && !preview && !summaryOnly ? () => edit(event, selected.index) : undefined;
  const content = (
    <>
      <header className="flex shrink-0 items-center gap-1 border-b border-separator px-5 py-3">
        <h2 className="me-auto text-base font-medium" id="event-heading">
          {entry.kind} details
        </h2>
        {preview && <span className="text-xs text-muted">Preview</span>}
        {event && !summaryOnly && (
          <RecordTableActions
            name={aircraft.registration + " " + entry.kind.toLowerCase()}
            onEdit={onEdit}
            onDelete={preview ? undefined : () => setDeleting(true)}
          />
        )}
        <Button
          ref={closeButton}
          aria-label="Close event details"
          isIconOnly
          size="sm"
          variant="ghost"
          onPress={close}
        >
          <X size={17} aria-hidden />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 text-[13px] leading-5 wrap-anywhere">
        <div className="flex items-center gap-2">
          <span
            className="size-2.5 shrink-0 rounded-full border border-black/10"
            style={{ backgroundColor: aircraft.color }}
          />
          <span className="text-base font-semibold">{aircraft.registration}</span>
          <span className="ms-auto text-(--home-secondary)">{aircraft.type}</span>
        </div>
        <p className="mt-0.5 text-(--home-secondary)">{aircraft.ownerName}</p>
        {failed ? (
          <div className="mt-5 grid justify-items-start gap-3">
            <p role="alert">This event may have changed or is no longer available.</p>
            <Button size="sm" variant="outline" onPress={retry}>
              Reload calendar
            </Button>
          </div>
        ) : summaryOnly || event?.kind === "Maintenance" ? (
          <MaintenanceDetails
            entry={entry}
            work={event?.kind === "Maintenance" && !summaryOnly ? event.details : undefined}
            today={today}
          />
        ) : event ? (
          <FlightDetails
            flight={event.details}
            plane={aircraft.id}
            preview={preview}
            selected={selected}
            select={(segment) => setChoice({ item, segment })}
            crew={access.crew.filter((c) => !c.owner || c.owner === aircraft.owner)}
          />
        ) : (
          <div className="grid place-items-center py-12">
            <Spinner aria-label="Loading event details" />
          </div>
        )}
      </div>
      {(event || summaryOnly) && (
        <footer className="flex shrink-0 items-center justify-end gap-3 border-t border-separator px-5 py-3">
          {(preview || summaryOnly) && (
            <span className="me-auto text-xs text-muted">
              {preview ? "Preview only · Sample data" : "Read only"}
            </span>
          )}
          {summaryOnly ? (
            <Button size="sm" variant="outline" onPress={close}>
              Close
            </Button>
          ) : (
            <Button size="sm" className="rounded-lg" isDisabled={!onEdit} onPress={onEdit}>
              <Pencil size={14} aria-hidden /> Edit {entry.kind.toLowerCase()}
            </Button>
          )}
        </footer>
      )}
      {deleting && event && !preview && !summaryOnly && (
        <DeleteEvent
          event={event}
          registration={aircraft.registration}
          cancel={() => setDeleting(false)}
          done={close}
        />
      )}
    </>
  );
  if (mobile)
    return (
      <Sheet isOpen isDetached placement="right" onClose={close}>
        <Sheet.Backdrop variant="transparent" className="[&_.sheet__backdrop]:bg-black/10 dark:[&_.sheet__backdrop]:bg-black/25">
          <Sheet.Content className="w-[min(440px,calc(100vw-1rem))]">
            <Sheet.Dialog aria-labelledby="event-heading" className="h-full border border-border">
              {content}
            </Sheet.Dialog>
          </Sheet.Content>
        </Sheet.Backdrop>
      </Sheet>
    );
  // Keep the calendar interactive while the desktop sheet floats above it.
  return (
    <Surface
      role="region"
      aria-labelledby="event-heading"
      className="absolute inset-y-3 end-3 z-30 flex w-[clamp(360px,32vw,440px)] flex-col overflow-hidden rounded-[13px] border border-border bg-overlay text-foreground shadow-[0_6px_28px_rgb(0_0_0/0.12),0_2px_6px_rgb(0_0_0/0.05)] motion-safe:transition-[translate,opacity] motion-safe:duration-150 motion-safe:ease-out motion-safe:starting:translate-x-2 motion-safe:starting:opacity-0"
    >
      {content}
    </Surface>
  );
}
