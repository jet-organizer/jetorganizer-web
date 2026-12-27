import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getAircraftSession, loadAircraft } from "@/features/aircraft/models/access";
import { AircraftTable } from "@/features/aircraft/views/aircraft-table";
import { isDashboardPreview } from "@/shared/supabase/config";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Aircraft | JetOrganizer" };

async function Directory() {
  if (isDashboardPreview()) return <AircraftTable />;
  const session = await getAircraftSession(true);
  if (!session) notFound();
  const aircraft = await loadAircraft(session);
  return <AircraftTable aircraft={aircraft ?? []} canManage={session.fleet.canManage}
    unavailable={!aircraft} hasOwners={Object.keys(session.fleet.owners).length > 0} />;
}

export default function AircraftPage() {
  return <Suspense fallback={<ModuleLoading label="Loading aircraft" />}><Directory /></Suspense>;
}
