import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Spinner } from "@heroui/react";
import { getOwnerSession, loadOwnerDirectory } from "@/features/aircraft-owners/models/owner-access";
import { OwnersTable } from "@/features/aircraft-owners/views/owners-table";
import { isDashboardPreview } from "@/shared/supabase/config";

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
    <Suspense fallback={<Spinner aria-label="Loading aircraft owners" className="m-8" />}>
      <Directory />
    </Suspense>
  );
}
