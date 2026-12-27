"use client";

import { Button, Link, Modal, Tooltip } from "@heroui/react";
import { Hash, Info, Plane, Radio, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAircraft } from "../models/actions";
import { aircraftPath, newAircraftPath } from "@/features/dashboard/navigation";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { RecordTable, RecordTableActions } from "@/shared/ui/record-table";
import { sampleAircraft, type Aircraft } from "../models/aircraft";
import { usePreviewAircraft } from "../view-models/preview-aircraft";

const columns = [
  { id: "owner", label: "Aircraft owner", icon: UserRound },
  { id: "registration", label: "Registration", icon: Hash, isRowHeader: true },
  { id: "type", label: "Aircraft type", icon: Plane },
  { id: "status", label: "Status", icon: Radio },
] as const;

function AircraftActions({ aircraft, onDelete }: { aircraft: Aircraft; onDelete?: () => void }) {
  const router = useRouter();
  return (
    <div className="flex items-center justify-end gap-1">
      {!aircraft.hasScheduledMaintenance && (
        <Tooltip delay={250} closeDelay={100}>
          <Button
            aria-label={`Maintenance status for ${aircraft.registration}`}
            className="cursor-help"
            isIconOnly
            size="sm"
            variant="ghost"
          >
            <Info aria-hidden="true" size={16} className="fill-current text-danger [&_path]:stroke-danger-foreground" />
          </Button>
          <Tooltip.Content
            placement="top"
            className="max-w-52 rounded-md bg-overlay px-3 py-2 text-center text-sm break-normal text-overlay-foreground"
          >
            This aircraft does not have scheduled maintenance.
          </Tooltip.Content>
        </Tooltip>
      )}
      {onDelete && <RecordTableActions name={aircraft.registration}
        onEdit={() => router.push(`${aircraftPath}/${aircraft.id}/edit`)} onDelete={onDelete} />}
    </div>
  );
}

export function AircraftTable({ aircraft, canManage, unavailable, hasOwners }: {
  aircraft?: readonly Aircraft[]; canManage?: boolean; unavailable?: boolean; hasOwners?: boolean;
}) {
  const [target, setTarget] = useState<Aircraft | null>(null);
  const router = useRouter();
  const mockMode = useMockMode();
  const previewAircraft = usePreviewAircraft();
  const samples = mockMode ? sampleAircraft.filter(
    (sample) => !previewAircraft.some(({ registration }) => registration === sample.registration),
  ) : [];
  const preview = aircraft === undefined;
  const rows = preview ? [...previewAircraft, ...samples] : mockMode ? sampleAircraft : aircraft;
  const editable = canManage && !unavailable && mockMode === false;
  const isLoading = mockMode === null;

  return (
    <>
      {!preview && mockMode && (
        <p className="px-6 pt-4 text-sm text-muted">
          Showing sample aircraft. Turn off mock mode in <Link href="/app/settings">Settings</Link> to manage your fleet.
        </p>
      )}
      <RecordTable
        headingId="aircraft-heading"
        title="Aircraft"
        icon={Plane}
        itemName="aircraft"
        columns={columns}
        defaultSort="registration"
        rows={rows}
        isLoading={isLoading}
        addLabel="Add aircraft"
        emptyDescription={unavailable ? "The aircraft list is unavailable. Reload the page to try again."
          : editable && !hasOwners ? "Add an active aircraft owner before creating an aircraft."
          : editable || preview ? "Add your first aircraft to start building your fleet." : "There are no aircraft in this account."}
        onAdd={preview || (editable && hasOwners) ? () => router.push(newAircraftPath) : undefined}
        renderRowActions={(aircraft) => <AircraftActions aircraft={aircraft}
          onDelete={editable ? () => setTarget(aircraft) : undefined} />}
      />
      {editable && target && <DeleteAircraftDialog aircraft={target} close={() => setTarget(null)} />}
    </>
  );
}

function DeleteAircraftDialog({ aircraft, close }: { aircraft: Aircraft; close: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    if (pending || !aircraft.revision) return;
    setPending(true);
    try {
      const { id, revision } = aircraft;
      const message = await deleteAircraft({ id, revision });
      if (message) setError(message);
      else close();
    } catch {
      setError("The aircraft could not be deleted. Reload the page and try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={(open) => { if (!open && !pending) close(); }}>
      <Modal.Container>
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
          <Modal.Header><Modal.Heading>Delete aircraft?</Modal.Heading></Modal.Header>
          <Modal.Body>
            <p className="text-sm text-muted">
              Permanently delete <strong className="text-foreground">{aircraft.registration}</strong>?
              This action cannot be undone.
            </p>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </Modal.Body>
          <Modal.Footer>
            <Button size="sm" variant="outline" slot="close" isDisabled={pending}>Cancel</Button>
            <Button size="sm" variant="danger" onPress={remove} isPending={pending}>Delete aircraft</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
