import type { Metadata } from "next";
import { Suspense } from "react";
import { AircraftEditor } from "@/features/aircraft/views/aircraft-editor";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Edit aircraft | JetOrganizer" };

export default function EditAircraftPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<ModuleLoading label="Loading aircraft" />}><AircraftEditor params={params} /></Suspense>;
}
