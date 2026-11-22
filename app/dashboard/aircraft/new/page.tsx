import type { Metadata } from "next";
import { NewAircraftView } from "@/features/aircraft/views/new-aircraft-view";

export const metadata: Metadata = { title: "Add aircraft | JetOrganizer" };

export default function NewAircraftPage() {
  return <NewAircraftView />;
}
