"use client";

import { Button, Tooltip } from "@heroui/react";
import { Hash, Info, Plane, Plus, Radio, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { newAircraftPath } from "@/features/dashboard/navigation";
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

function AircraftActions({ aircraft }: { aircraft: Aircraft }) {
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
      <RecordTableActions name={aircraft.registration} />
    </div>
  );
}

function AddAircraftButton({ size }: { size: "sm" | "md" }) {
  const router = useRouter();

  return (
    <Button size={size} variant="primary" className="rounded-lg" onPress={() => router.push(newAircraftPath)}>
      <Plus aria-hidden="true" size={16} />
      Add aircraft
    </Button>
  );
}

export function AircraftTable({ aircraft }: { aircraft?: readonly Aircraft[] }) {
  const mockMode = useMockMode();
  const previewAircraft = usePreviewAircraft();
  const samples = mockMode ? sampleAircraft.filter(
    (sample) => !previewAircraft.some(({ registration }) => registration === sample.registration),
  ) : [];
  const rows = aircraft ?? [...previewAircraft, ...samples];
  const isLoading = aircraft === undefined && mockMode === null;

  return (
    <RecordTable
      headingId="aircraft-heading"
      title="All aircrafts"
      icon={Plane}
      itemName="aircraft"
      columns={columns}
      defaultSort="registration"
      rows={rows}
      isLoading={isLoading}
      emptyDescription="Add your first aircraft to start building your fleet."
      renderAddButton={(size) => <AddAircraftButton size={size} />}
      renderRowActions={(aircraft) => <AircraftActions aircraft={aircraft} />}
    />
  );
}
