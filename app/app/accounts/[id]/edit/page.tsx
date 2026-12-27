import { Spinner } from "@heroui/react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getAccountProvisioningClient } from "@/features/accounts/models/account-access";
import type { ManagedAccount } from "@/features/accounts/models/new-account";
import { NewAccountView } from "@/features/accounts/views/new-account-view";
import { accountLogoBucket } from "@/features/settings/models/account-branding";

export const metadata: Metadata = { title: "Edit account | JetOrganizer" };

type EditAccountProps = { params: Promise<{ id: string }> };

async function AccountForm({ params }: EditAccountProps) {
  const { id } = await params;
  const client = await getAccountProvisioningClient();
  if (!client) notFound();

  const { data, error } = await client.rpc("get_managed_account", { target_id: id });
  if (error?.code === "22P02" || (!error && !data)) notFound();
  if (error) throw new Error("The account could not be loaded.");

  const initial: ManagedAccount = data;
  if (initial.account.logo_path) {
    const { data: logo } = await client.storage.from(accountLogoBucket).createSignedUrl(initial.account.logo_path, 3600);
    initial.logoUrl = logo?.signedUrl;
  }
  return <NewAccountView key={id} initial={initial} canCreate />;
}

export default function EditAccountPage({ params }: EditAccountProps) {
  return (
    <Suspense fallback={<div className="grid place-items-center py-12"><Spinner aria-label="Loading account form" /></div>}>
      <AccountForm params={params} />
    </Suspense>
  );
}
