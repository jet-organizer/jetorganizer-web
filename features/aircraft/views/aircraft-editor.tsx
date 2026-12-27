import { notFound, redirect } from "next/navigation";
import { aircraftPath } from "@/features/dashboard/navigation";
import { isDashboardPreview } from "@/shared/supabase/config";
import { getAircraftSession, loadAircraftDetails } from "../models/access";
import { NewAircraftView } from "./new-aircraft-view";

export async function AircraftEditor({ params }: { params?: Promise<{ id: string }> }) {
  if (isDashboardPreview() && !params) return <NewAircraftView />;
  const session = await getAircraftSession(true);
  if (!session?.fleet.canManage) notFound();
  const id = (await params)?.id;
  const initial = id ? await loadAircraftDetails(session, id) : undefined;
  if (id && !initial) notFound();
  if (!Object.keys(session.fleet.owners).length) redirect(aircraftPath);
  return <NewAircraftView key={initial?.revision ?? session.fleet.id} fleet={session.fleet} initial={initial ?? undefined} />;
}
