"use client";

import { Button, Link, Modal } from "@heroui/react";
import { Building2, Eye, Mail, MapPin, Radio, Send, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { aircraftOwnersPath, newAccountPath } from "@/features/dashboard/navigation";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { EmptyState } from "@/shared/ui/empty-state";
import { RecordTable, RecordTableActions } from "@/shared/ui/record-table";
import type { OwnerRow } from "../models/owner";
import { deleteAircraftOwner } from "../models/owner-actions";

const columns = [
  { id: "name", label: "Aircraft owner", icon: Send, isRowHeader: true },
  { id: "accountName", label: "Account", icon: Building2 },
  { id: "contactName", label: "Contact name", icon: UserRound },
  { id: "email", label: "Email", icon: Mail, className: "wrap-anywhere" },
  { id: "address", label: "Address", icon: MapPin, className: "wrap-anywhere" },
  { id: "status", label: "Status", icon: Radio },
] as const;

type DirectoryProps = {
  rows: OwnerRow[];
  canManage: boolean;
  hasAccounts: boolean;
  unavailable: boolean;
};

export function OwnersTable({ rows, canManage, hasAccounts, unavailable }: DirectoryProps) {
  const router = useRouter();
  const mock = useMockMode();
  const [viewed, setViewed] = useState<OwnerRow | null>(null);
  const [target, setTarget] = useState<OwnerRow | null>(null);
  const editable = canManage && !mock && !unavailable && hasAccounts;
  if (mock || (!unavailable && !hasAccounts && canManage)) {
    return (
      <section className="flex min-h-full flex-col p-6">
        <EmptyState
          headingId="owners-heading" title="Aircraft Owners" icon={Send}
          description={mock ? "Turn off mock mode in Settings to manage aircraft owners." : "Create an account before adding its first aircraft owner."}
        >
          <Link href={mock ? "/app/settings" : newAccountPath}>{mock ? "Open settings" : "Add account"}</Link>
        </EmptyState>
      </section>
    );
  }
  return (
    <>
      <RecordTable
        headingId="owners-heading" title="Aircraft Owners" icon={Send}
        itemName="aircraft owner" itemPlural="aircraft owners"
        columns={columns} defaultSort="name" rows={rows} isLoading={mock === null}
        emptyDescription={unavailable
          ? "The aircraft owners list is unavailable. Try reloading the page."
          : "Your aircraft owners will appear here with their accounts and contact details."}
        onAdd={editable ? () => router.push(`${aircraftOwnersPath}/new`) : undefined}
        renderRowActions={(owner) => (
          <div className="flex justify-end">
            {!editable && (
              <Button isIconOnly size="sm" variant="ghost" aria-label={`View ${owner.name}`} onPress={() => setViewed(owner)}>
                <Eye size={16} aria-hidden="true" />
              </Button>
            )}
            {editable && <RecordTableActions
              name={owner.name}
              onEdit={() => router.push(`${aircraftOwnersPath}/${owner.id}/edit`)}
              onDelete={() => setTarget(owner)}
            />}
          </div>
        )}
      />
      {viewed && <OwnerSummary owner={viewed} close={() => setViewed(null)} />}
      {editable && target && <DeleteOwnerDialog owner={target} close={() => setTarget(null)} />}
    </>
  );
}

function OwnerSummary({ owner, close }: { owner: OwnerRow; close: () => void }) {
  const fields = [
    ["Account", owner.accountName], ["Owner type", owner.type], ["Status", owner.status],
    ["Contact name", owner.contactName], ["Email", owner.email], ["Phone number", owner.phone],
    ["Address", owner.address], ["Billing address", owner.billingAddress],
  ];
  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => { if (!open) close(); }}>
      <Modal.Container>
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
          <Modal.CloseTrigger />
          <Modal.Header><Modal.Heading>{owner.name}</Modal.Heading></Modal.Header>
          <Modal.Body>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
              {fields.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
          </Modal.Body>
          <Modal.Footer><Button size="sm" variant="outline" slot="close">Close</Button></Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

function DeleteOwnerDialog({ owner, close }: { owner: OwnerRow; close: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    if (pending) return;
    setPending(true);
    try {
      const { id, accountId, revision } = owner;
      const message = await deleteAircraftOwner({ id, accountId, revision });
      if (message) setError(message);
      else close();
    } catch {
      setError("The aircraft owner could not be deleted. Reload the page and try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Modal.Backdrop isOpen isDismissable={!pending} onOpenChange={(open) => { if (!open && !pending) close(); }}>
      <Modal.Container>
        <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
          <Modal.Header><Modal.Heading>Delete aircraft owner?</Modal.Heading></Modal.Header>
          <Modal.Body>
            <p className="text-sm text-muted">
              Permanently delete <strong className="text-foreground">{owner.name}</strong> from {owner.accountName}?
              This action cannot be undone.
            </p>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </Modal.Body>
          <Modal.Footer>
            <Button size="sm" variant="outline" slot="close" isDisabled={pending}>Cancel</Button>
            <Button size="sm" variant="danger" onPress={remove} isPending={pending}>Delete aircraft owner</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
