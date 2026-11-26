import type { Metadata } from "next";
import { Suspense } from "react";
import { Spinner } from "@heroui/react";
import type { Account } from "@/features/accounts/models/account";
import { getAccountProvisioningClient } from "@/features/accounts/models/account-access";
import { AccountsTable } from "@/features/accounts/views/accounts-table";

export const metadata: Metadata = { title: "Accounts | JetOrganizer" };

type AccountDirectoryRow = {
  id: string;
  account_name: string;
  contact_name: string;
  contact_email: string | null;
  is_company: boolean;
  is_person: boolean;
  created_at: string;
  status: "active" | "inactive";
};

async function AccountDirectory() {
  const client = await getAccountProvisioningClient();
  if (!client) return <AccountsTable />;

  const { data, error } = await client.rpc("list_managed_accounts");
  const rows = Array.isArray(data) ? data.map((row: AccountDirectoryRow): Account => ({
    id: row.id,
    company: row.account_name,
    contactName: row.contact_name || "—",
    email: row.contact_email ?? "—",
    accountType: row.is_company ? "Company" : row.is_person ? "Person" : "—",
    createdAt: row.created_at,
    status: row.status === "active" ? "Active" : "Inactive",
  })) : undefined;

  return <AccountsTable accounts={rows} directoryUnavailable={Boolean(error)} canCreate />;
}

export default function AccountsPage() {
  return (
    <Suspense fallback={<div className="grid place-items-center py-12"><Spinner aria-label="Loading accounts" /></div>}>
      <AccountDirectory />
    </Suspense>
  );
}
