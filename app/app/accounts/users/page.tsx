import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDirectorySession } from "@/features/users/models/access";
import { UsersTable } from "@/features/users/views/users-table";
import { isDashboardPreview } from "@/shared/supabase/config";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Users | JetOrganizer" };

async function Directory() {
  if (isDashboardPreview()) return <UsersTable />;
  const session = await getDirectorySession();
  if (!session || session.actor.level === "denied") notFound();
  const [{ data, error }, crew] = await Promise.all([
    session.client.rpc("user_directory"),
    session.client.rpc("crew_workspace", { members_only: true }),
  ]);
  if (error?.code === "42501") notFound();
  return <UsersTable actor={session.actor} crewIds={crew.data?.members.map(({ id }: { id: string }) => id)} directory={data ?? undefined} />;
}

export default function UsersPage() {
  return (
    <Suspense fallback={<ModuleLoading label="Loading users" />}>
      <Directory />
    </Suspense>
  );
}
