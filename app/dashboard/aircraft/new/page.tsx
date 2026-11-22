import type { Metadata } from "next";
import aircraftCatalog from "@/docs/aircraft-types.json";
import { NewAircraftView } from "@/features/aircraft/views/new-aircraft-view";
import { newAircraftTitle } from "@/features/dashboard/navigation";

export const metadata: Metadata = { title: `${newAircraftTitle} | JetOrganizer` };

const aircraftTypes = [...new Set(aircraftCatalog.map(({ aircraftType }) => aircraftType.trim().toUpperCase()))]
  .sort((first, second) => first.localeCompare(second, "en-US"));

export default function NewAircraftPage() {
  return <NewAircraftView aircraftTypes={aircraftTypes} />;
}
