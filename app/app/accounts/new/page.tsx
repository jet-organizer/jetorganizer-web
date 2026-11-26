import { Spinner } from "@heroui/react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { getAccountProvisioningClient } from "@/features/accounts/models/account-access";
import { NewAccountView } from "@/features/accounts/views/new-account-view";
import { newAccountTitle } from "@/features/dashboard/navigation";

export const metadata: Metadata = { title: `${newAccountTitle} | JetOrganizer` };

async function AccountForm() {
  return <NewAccountView canCreate={Boolean(await getAccountProvisioningClient())} />;
}

export default function NewAccountPage() {
  return (
    <Suspense fallback={<div className="grid place-items-center py-12"><Spinner aria-label="Loading account form" /></div>}>
      <AccountForm />
    </Suspense>
  );
}
