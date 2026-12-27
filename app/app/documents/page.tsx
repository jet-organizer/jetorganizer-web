import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CrewDocuments } from "@/features/crew/views/crew-documents";
import { getDirectorySession } from "@/features/users/models/access";
import { isDashboardPreview } from "@/shared/supabase/config";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Crew documents | JetOrganizer" };
type Props = { searchParams: Promise<{ user?: string; sample?: string }> };

async function Documents({ searchParams }: Props) {
  const { user, sample } = await searchParams;
  const example = !user && sample === "training";
  if (isDashboardPreview()) return <CrewDocuments members={[]} records={[]} example={example} />;
  const session = await getDirectorySession();
  if (!session || session.actor.level === "denied") notFound();
  if (example) return <CrewDocuments members={[]} records={[]} example />;
  const { data, error } = await session.client.rpc("crew_workspace", { target: user ?? null });
  if (error?.code === "42501" || error?.code === "22P02") notFound();
  return <CrewDocuments key={user ?? "all"} memberId={user} members={data?.members ?? []}
    records={data?.records ?? []} unavailable={!!error} />;
}

export default function DocumentsPage(props: Props) {
  return <Suspense fallback={<ModuleLoading label="Loading crew documents" />}>
    <Documents {...props} />
  </Suspense>;
}
