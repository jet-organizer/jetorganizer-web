"use client";

import { Button } from "@heroui/react";
import { Building2, CalendarDays, Mail, Plus, Radio, Tags, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { newAccountPath } from "@/features/dashboard/navigation";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { formatRecordDate, RecordTable, RecordTableActions } from "@/shared/ui/record-table";
import { sampleAccounts, type Account } from "../models/account";
import { usePreviewAccounts } from "../view-models/preview-accounts";

const columns = [
  { id: "company", label: "Company", icon: Building2, isRowHeader: true },
  { id: "contactName", label: "Contact name", icon: UserRound },
  { id: "email", label: "Email", icon: Mail, className: "wrap-anywhere" },
  { id: "accountType", label: "Account type", icon: Tags },
  { id: "createdAt", label: "Creation date", icon: CalendarDays, format: formatRecordDate },
  { id: "status", label: "Status", icon: Radio },
] as const;

export function AccountsTable({ accounts = [], canCreate = false, directoryUnavailable = false }: {
  accounts?: readonly Account[];
  canCreate?: boolean;
  directoryUnavailable?: boolean;
}) {
  const router = useRouter();
  const mockMode = useMockMode();
  const previews = usePreviewAccounts();

  return (
    <RecordTable
      headingId="accounts-heading"
      title="Accounts"
      icon={Building2}
      itemName="account"
      itemPlural="accounts"
      columns={columns}
      defaultSort="company"
      rows={mockMode ? [...previews, ...sampleAccounts] : accounts}
      isLoading={mockMode === null}
      minWidth="57rem"
      emptyDescription={!mockMode && directoryUnavailable ? "The accounts list is unavailable. Try reloading the page." : undefined}
      renderAddButton={(size) => (
        <Button
          size={size}
          variant="primary"
          className="rounded-lg"
          isDisabled={!mockMode && !canCreate}
          onPress={() => router.push(newAccountPath)}
        >
          <Plus aria-hidden="true" size={16} />
          Add new account
        </Button>
      )}
      renderRowActions={(account) => (
        <div className="flex items-center justify-end">
          <RecordTableActions name={account.company} />
        </div>
      )}
    />
  );
}
