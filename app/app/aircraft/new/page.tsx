import type { Metadata } from "next";
import { Suspense } from "react";
import { AircraftEditor } from "@/features/aircraft/views/aircraft-editor";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Add aircraft | JetOrganizer" };

export default function NewAircraftPage() {
  return <Suspense fallback={<ModuleLoading label="Loading aircraft" />}><AircraftEditor /></Suspense>;
}
