"use client";

import { Button, Form, Link, Modal } from "@heroui/react";
import { Building2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type SyntheticEvent } from "react";
import { readAircraftOwner } from "@/features/accounts/models/new-account";
import {
  AccountComboBox, AccountInformationFields, AccountLogoField, BillingAddressFields,
  MainContactFields, accountFieldGrid,
} from "@/features/accounts/views/new-account-fields";
import { aircraftOwnersPath } from "@/features/dashboard/navigation";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { createDraftId } from "@/shared/ui/create-draft-id";
import { FormField, FormSection, RecordFormHeader } from "@/shared/ui/form-fields";
import { HexColorPicker } from "@/shared/ui/hex-color-picker";
import { ModuleLoading } from "@/shared/ui/module-loading";
import type { OwnerAccount, OwnerDetails } from "../models/owner";
import { saveAircraftOwner } from "../models/owner-actions";
import "@/shared/ui/record-form.css";

type OwnerFormProps = {
  accounts: OwnerAccount[];
  fixedAccountId: string | null;
  initial?: OwnerDetails;
};

type Draft = { id: string; form: FormData; name: string; accountName: string };

export function OwnerForm({ accounts, fixedAccountId, initial }: OwnerFormProps) {
  const router = useRouter();
  const mock = useMockMode();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const fixedAccount = accounts.find(({ id }) => id === fixedAccountId);
  if (mock === null) return <ModuleLoading label="Loading aircraft owner" />;
  if (mock) return <Link href="/app/settings" className="m-6">Turn off mock mode in Settings to manage aircraft owners</Link>;

  function review(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = readAircraftOwner(form);
    if (result.error) return setError(result.error);
    const account = accounts.find(({ id }) => id === result.accountId);
    if (!account) return setError("Select an available account.");
    setError(null);
    setDraft({ id: initial?.id ?? createDraftId(), form, name: result.details.aircraft_owner_name, accountName: account.name });
  }

  async function save() {
    if (!draft || pending) return;
    setPending(true);
    try {
      const message = await saveAircraftOwner(draft.id, initial?.revision ?? null, draft.form);
      if (message) return setError(message);
      setDraft(null);
      router.replace(aircraftOwnersPath);
    } catch {
      setError("The aircraft owner could not be saved. Reload the page and try again.");
    } finally {
      setPending(false);
    }
  }

  const accountField = fixedAccount ? (
    <>
      <input type="hidden" name="account_id" value={fixedAccount.id} />
      <FormField name="account_label" label="Account" value={fixedAccount.name} isReadOnly />
    </>
  ) : (
    <AccountComboBox label="Account" name="account_id" icon={Building2} isRequired
      items={accounts.map(({ id, name }) => ({ id, label: name }))} />
  );

  return (
    <section aria-labelledby="owner-heading" className="record-form-view text-foreground">
      <RecordFormHeader id="owner-heading" title={initial ? "Edit aircraft owner" : "Add aircraft owner"}
        parent="Aircraft Owners" href={aircraftOwnersPath} />
      <Form className="flex flex-col gap-4" onSubmit={review}>
        <div className="record-form-width flex flex-col gap-4">
          <AccountInformationFields initial={initial} accountField={accountField} />
          <BillingAddressFields initial={initial} forOwner />
          <MainContactFields initial={initial} lockEmail={Boolean(initial)} />
          <FormSection title="Aircraft owner settings">
            <div className={accountFieldGrid}>
              <AccountLogoField initial={initial} />
              <HexColorPicker label="Color" name="brand_color" defaultColor={initial?.account.brand_color ?? "#000000"} />
            </div>
          </FormSection>
          {!draft && error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
        <footer>
          <div className="record-form-width justify-end">
            <Link href={aircraftOwnersPath} className="rounded-lg px-3 py-2 text-sm text-foreground">Cancel</Link>
            <Button type="submit" size="sm" variant="primary" className="rounded-lg" isDisabled={pending}>Continue</Button>
          </div>
        </footer>
      </Form>
      <Modal.Backdrop isOpen={draft !== null} isDismissable={!pending} onOpenChange={(open) => {
        if (!open && !pending) { setDraft(null); setError(null); }
      }}>
        <Modal.Container>
          <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
            <Modal.Header><Modal.Heading>{initial ? "Save changes?" : "Create aircraft owner?"}</Modal.Heading></Modal.Header>
            <Modal.Body>
              <p className="text-sm text-muted">{initial ? "Save changes to" : "Add"}{" "}
                <strong className="text-foreground">{draft?.name}</strong> {initial ? "in" : "to"} {draft?.accountName}?
              </p>
              {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            </Modal.Body>
            <Modal.Footer>
              <Button size="sm" variant="outline" slot="close" isDisabled={pending}>Keep editing</Button>
              <Button size="sm" variant="primary" onPress={save} isPending={pending}>
                {initial ? "Save changes" : "Create aircraft owner"}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </section>
  );
}
