import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getOwnerSession, loadOwnerDirectory } from "@/features/aircraft-owners/models/owner-access";
import { OwnersTable } from "@/features/aircraft-owners/views/owners-table";
import { isDashboardPreview } from "@/shared/supabase/config";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Aircraft Owners | JetOrganizer" };

async function Directory() {
  const session = await getOwnerSession();
  if (!session?.access.canRead && !isDashboardPreview()) notFound();
  const directory = session ? await loadOwnerDirectory(session) : null;
  return <OwnersTable rows={directory?.rows ?? []} hasAccounts={directory?.hasAccounts ?? false}
    canManage={session?.access.canManage ?? false} unavailable={!directory} />;
}

export default function OwnersPage() {
  return (
    <Suspense fallback={<ModuleLoading label="Loading aircraft owners" />}>
      <Directory />
    </Suspense>
  );
}
