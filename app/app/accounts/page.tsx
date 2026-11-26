import type { Metadata } from "next";
import { AccountsTable } from "@/features/accounts/views/accounts-table";

export const metadata: Metadata = { title: "Accounts | JetOrganizer" };

export default function AccountsPage() {
  return <AccountsTable />;
}
