import type { Metadata } from "next";
import { AircraftTable } from "@/features/aircraft/views/aircraft-table";

export const metadata: Metadata = { title: "Aircrafts | JetOrganizer" };

export default function AircraftPage() {
  return <AircraftTable />;
}
