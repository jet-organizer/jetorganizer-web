import type { Metadata } from "next";
import { NewAircraftView } from "@/features/aircraft/views/new-aircraft-view";
import { newAircraftTitle } from "@/features/dashboard/navigation";

export const metadata: Metadata = { title: `${newAircraftTitle} | JetOrganizer` };

export default function NewAircraftPage() {
  return <NewAircraftView />;
}
