"use client";

import { Button, Modal } from "@heroui/react";
import { useState } from "react";
import { Building2, CalendarDays, Mail, Radio, Tags, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { accountsPath, newAccountPath } from "@/features/dashboard/navigation";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { formatRecordDate, RecordTable, RecordTableActions } from "@/shared/ui/record-table";
import { deleteManagedAccount } from "../models/account-actions";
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

  const canManage = mockMode === false && canCreate;
  const [target, setTarget] = useState<Account | null>(null);

  return (
    <>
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
        emptyDescription={!mockMode && directoryUnavailable
          ? "The accounts list is unavailable. Try reloading the page."
          : "Your accounts will appear here with their contact details and status."}
        onAdd={mockMode || canCreate ? () => router.push(newAccountPath) : undefined}
        renderRowActions={(account) => (
          <div className="flex items-center justify-end">
            <RecordTableActions
              name={account.company}
              onEdit={canManage ? () => router.push(`${accountsPath}/${account.id}/edit`) : undefined}
              onDelete={canManage ? () => setTarget(account) : undefined}
            />
          </div>
        )}
      />
      {canManage && target && <DeleteAccountDialog account={target} onClose={() => setTarget(null)} />}
    </>
  );
}

function DeleteAccountDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmDelete() {
    if (pending) return;
    setPending(true);
    try {
      const message = await deleteManagedAccount(account.id, account.company);
      if (message) setError(message);
      else onClose();
    } catch {
      setError("The account could not be deleted. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={(open) => {
      if (!open && !pending) onClose();
    }}>
      <Modal.Container>
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
          <Modal.Header>
            <Modal.Heading>Delete account?</Modal.Heading>
          </Modal.Header>
          <Modal.Body>
            <p className="text-sm text-muted">
              Permanently delete <strong className="font-medium text-foreground">{account.company}</strong> and its settings?
              This action cannot be undone.
            </p>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </Modal.Body>
          <Modal.Footer>
            <Button size="sm" variant="outline" slot="close" isDisabled={pending}>Cancel</Button>
            <Button size="sm" variant="danger" onPress={confirmDelete} isPending={pending}>Delete account</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
