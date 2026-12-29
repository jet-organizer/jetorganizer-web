import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MaintenanceLogbooks } from "@/features/logbooks/maintenance-logbooks";
import { discrepancyRow } from "@/features/logbooks/maintenance";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { getScheduleSession } from "@/features/scheduling/models/access";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Maintenance Logbooks | JetOrganizer" };

async function MaintenanceContent() {
  const session = await getScheduleSession();
  if (!session?.access.isAccount) notFound();
  const [{ data, error }, options, repairs] = await Promise.all([
    session.client.rpc("maintenance_logbooks"),
    session.client.rpc("maintenance_report_options"),
    session.client.rpc("maintenance_repair_summary"),
  ]);
  if (error?.code === "42501") notFound();
  if (error || !Array.isArray(data)) {
    return <p role="alert" className="p-6">{error?.code === "PGRST202"
      ? "Maintenance logbooks are awaiting a database update."
      : "Unable to load maintenance logbooks. Reload to try again."}</p>;
  }
  const testDate = (await getVerifiedSession())?.profile ? new Date().toISOString().slice(0, 10) : undefined;
  return <>
    {options.error && <p className="mx-6 mt-4 text-sm text-muted" role="status">
      {options.error.code === "PGRST202" ? "New entries are awaiting a database update." : "Unable to load the reporting form. Reload to try again."}
    </p>}
    <MaintenanceLogbooks rows={data.map(row => discrepancyRow(row, testDate, repairs.data?.[row.id]))}
      testDate={testDate} options={options.data} />
  </>;
}

export default function MaintenanceLogbooksPage() {
  return <Suspense fallback={<ModuleLoading label="Loading maintenance logbooks" />}><MaintenanceContent /></Suspense>;
}
