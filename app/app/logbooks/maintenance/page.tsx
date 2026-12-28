import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MaintenanceLogbooks } from "@/features/logbooks/maintenance-logbooks";
import { discrepancyRow } from "@/features/logbooks/maintenance";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Maintenance Logbooks | JetOrganizer" };

async function MaintenanceContent() {
  const session = await getScheduleSession();
  if (!session?.access.isAccount) notFound();
  const { data, error } = await session.client.rpc("maintenance_logbooks");
  if (error?.code === "42501") notFound();
  if (error || !Array.isArray(data)) {
    return <p role="alert" className="p-6">{error?.code === "PGRST202"
      ? "Maintenance logbooks are awaiting a database update."
      : "Unable to load maintenance logbooks. Reload to try again."}</p>;
  }
  return <MaintenanceLogbooks rows={data.map(discrepancyRow)} />;
}

export default function MaintenanceLogbooksPage() {
  return <Suspense fallback={<ModuleLoading label="Loading maintenance logbooks" />}><MaintenanceContent /></Suspense>;
}
