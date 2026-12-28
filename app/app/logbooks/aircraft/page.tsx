import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AircraftLogbooks } from "@/features/logbooks/aircraft-logbooks";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Aircraft Logbooks | JetOrganizer" };

async function LogbookContent() {
  const session = await getScheduleSession(true);
  if (!session) notFound();
  const { data, error } = await session.client.rpc("aircraft_logbooks_list");
  if (error) return <p role="alert" className="p-6">Unable to load aircraft logbooks. Reload to try again.</p>;
  if (!Array.isArray(data) || data.some(entry => !entry.status || !("fuel_limit" in entry) || !Array.isArray(entry.history))) {
    return <p role="alert" className="p-6">Aircraft logbooks are awaiting a database update. Try again after the update.</p>;
  }
  const names = Object.fromEntries(session.access.crew.map(({ id, name }) => [id, name]));
  return <AircraftLogbooks entries={data} names={names} />;
}

export default function AircraftLogbooksPage() {
  return <Suspense fallback={<ModuleLoading label="Loading aircraft logbooks" />}><LogbookContent /></Suspense>;
}
