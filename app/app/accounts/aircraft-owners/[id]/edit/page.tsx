import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnerEditor } from "@/features/aircraft-owners/views/owner-editor";
import { ModuleLoading } from "@/shared/ui/module-loading";

export const metadata: Metadata = { title: "Edit aircraft owner | JetOrganizer" };

export default function EditOwnerPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<ModuleLoading label="Loading aircraft owner" />}>
      <OwnerEditor params={params} />
    </Suspense>
  );
}
