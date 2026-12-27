import { Spinner } from "@heroui/react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { OwnerEditor } from "@/features/aircraft-owners/views/owner-editor";

export const metadata: Metadata = { title: "Edit aircraft owner | JetOrganizer" };

export default function EditOwnerPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Spinner aria-label="Loading aircraft owner" className="m-8" />}>
      <OwnerEditor params={params} />
    </Suspense>
  );
}
