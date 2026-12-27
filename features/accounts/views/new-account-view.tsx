"use client";

import { Button, Form, Link, Modal } from "@heroui/react";
import { Building2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type SyntheticEvent } from "react";
import { accountsPath, newAccountTitle } from "@/features/dashboard/navigation";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { saveManagedAccount } from "../models/account-actions";
import { readNewAccount, type ManagedAccount, type NewAccount } from "../models/new-account";
import { savePreviewAccount } from "../view-models/preview-accounts";
import { AccountInformationFields, AccountSettingsFields, BillingAddressFields, LandingControlFields, MainContactFields } from "./new-account-fields";
import { RecordFormHeader } from "@/shared/ui/form-fields";
import "@/shared/ui/record-form.css";


function createDraftId() {
  // The browser's randomUUID() is restricted to secure origins.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

type AccountDraft = {
  id: string;
  formData: FormData;
  details: NewAccount;
  isPreview: boolean;
};

export function NewAccountView({ canCreate, initial }: { canCreate: boolean; initial?: ManagedAccount }) {
  const router = useRouter();
  const mockMode = useMockMode();
  const [draft, setDraft] = useState<AccountDraft | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);

  if (initial && mockMode !== false) {
    return mockMode ? <Link href={accountsPath}>Return to Accounts to leave preview mode</Link> : null;
  }

  function reviewAccount(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mockMode === null || (!mockMode && !canCreate)) return;

    const formData = new FormData(event.currentTarget);
    const details = readNewAccount(formData);
    if (details.error) {
      setFormError(details.error);
      return;
    }

    setFormError(null);
    setSaveError(null);
    setDraft({ id: initial?.account.id ?? createDraftId(), formData, details, isPreview: mockMode });
  }

  async function saveAccount() {
    if (!draft || isSaving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const error = draft.isPreview
        ? await savePreviewAccount(draft.id, draft.details)
        : await saveManagedAccount(draft.id, draft.formData, initial?.revision);
      if (error) {
        setSaveError(error);
        return;
      }

      setDraft(null);
      router.replace(accountsPath);
    } catch {
      setSaveError("The account could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="new-account-heading" className="record-form-view text-foreground">
      <RecordFormHeader id="new-account-heading" title={initial ? "Edit account" : newAccountTitle} parent="Accounts" href={accountsPath} />
      <Form className="flex flex-col gap-4" onSubmit={reviewAccount}>
        <div className="record-form-width flex flex-col gap-4">
          <AccountInformationFields initial={initial} />
          <BillingAddressFields initial={initial} />
          <MainContactFields initial={initial} />
          <AccountSettingsFields initial={initial} />
          <LandingControlFields initial={initial} />
          {formError && <p role="alert" className="text-sm text-danger">{formError}</p>}
        </div>
        <footer>
          <div className="record-form-width">
            {mockMode === true && <p className="text-xs text-muted">Accounts are saved for this browser session.</p>}
            {mockMode === false && !canCreate && <p className="text-xs text-muted">Only JetOrganizer superadmins can create accounts.</p>}
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Link href={accountsPath} className="rounded-lg px-3 py-2 text-sm text-foreground">Cancel</Link>
              <Button type="submit" size="sm" variant="primary" className="rounded-lg" isDisabled={mockMode === null || (!mockMode && !canCreate)}>
                Continue
              </Button>
            </div>
          </div>
        </footer>
      </Form>

      <Modal.Backdrop isOpen={draft !== null} isDismissable={!isSaving} onOpenChange={(open) => {
        if (!open && !isSaving) setDraft(null);
      }}>
        <Modal.Container>
          <Modal.Dialog className="rounded-[13px] border border-border sm:max-w-md">
            <Modal.CloseTrigger isDisabled={isSaving} />
            <Modal.Header>
              <Modal.Icon className="bg-surface-secondary text-muted"><Building2 aria-hidden="true" size={19} /></Modal.Icon>
              <Modal.Heading>{initial ? "Save changes?" : "Create account?"}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <p className="text-sm text-muted">
                {initial ? "Save changes to" : "Add"} <strong className="font-medium text-foreground">{draft?.details.account.account_name}</strong>{!initial && " to Accounts"}{draft?.isPreview ? " for this browser session." : "."}
              </p>
              {saveError && <p role="alert" className="text-sm text-danger">{saveError}</p>}
            </Modal.Body>
            <Modal.Footer>
              <Button size="sm" variant="outline" slot="close" isDisabled={isSaving}>Keep editing</Button>
              <Button size="sm" variant="primary" className="rounded-lg" onPress={saveAccount} isPending={isSaving}>{initial ? "Save changes" : "Create account"}</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </section>
  );
}
