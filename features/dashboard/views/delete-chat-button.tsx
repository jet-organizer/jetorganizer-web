"use client";

import { AlertDialog, Button, Input } from "@heroui/react";
import { Check, Copy, Trash2 } from "lucide-react";
import { useId, useState } from "react";

const confirmationWord = "delete";

export function DeleteChatButton({ title, onDelete }: { title: string; onDelete: () => void }) {
  const confirmationHintId = useId();
  const [confirmation, setConfirmation] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const canDelete = confirmation === confirmationWord;

  async function copyConfirmationWord() {
    try {
      await navigator.clipboard.writeText(confirmationWord);
      setCopyStatus("Confirmation word copied.");
    } catch {
      setCopyStatus("Unable to copy. Type delete to confirm.");
    }
  }

  function deleteChat() {
    if (canDelete) onDelete();
  }

  return (
    <AlertDialog>
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label={`Delete chat: ${title}`}
        className="mr-1 size-7 shrink-0 text-muted transition-opacity hover:text-danger pointer-fine:opacity-0 pointer-fine:group-hover/chat:opacity-100 pointer-fine:group-focus-within/chat:opacity-100"
        onPress={() => {
          setConfirmation("");
          setCopyStatus("");
        }}
      >
        <Trash2 aria-hidden="true" className="size-4" strokeWidth={1.75} />
      </Button>
      <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="max-w-[525px] gap-0 rounded-2xl border border-border bg-surface p-5">
            <AlertDialog.CloseTrigger aria-label="Close" />
            <AlertDialog.Header className="pr-8">
              <AlertDialog.Heading className="text-lg font-semibold">Delete conversation</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body className="mt-2 space-y-2 text-sm text-muted">
              <p className="wrap-anywhere">
                This will delete <strong className="font-semibold text-foreground">“{title}”</strong> and all its messages.
              </p>
              <p className="text-danger">This action cannot be undone.</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span>Type</span>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="Copy confirmation word: delete"
                  className="min-w-0 gap-1.5 px-2 text-foreground"
                  onPress={copyConfirmationWord}
                >
                  {confirmationWord}
                  {copyStatus === "Confirmation word copied." ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                </Button>
                <span>to confirm.</span>
                <span role="status" className="sr-only">{copyStatus}</span>
              </div>
              <p id={confirmationHintId} className="sr-only">Type {confirmationWord} to confirm.</p>
              <Input
                fullWidth
                autoFocus
                autoComplete="off"
                spellCheck={false}
                aria-label="Confirmation word"
                aria-describedby={confirmationHintId}
                placeholder="Type delete to confirm"
                variant="secondary"
                className="border border-border"
                value={confirmation}
                onChange={(event) => setConfirmation(event.currentTarget.value)}
              />
            </AlertDialog.Body>
            <AlertDialog.Footer className="mt-4 flex-wrap justify-start gap-2">
              <Button
                size="sm"
                variant="danger"
                isDisabled={!canDelete}
                onPress={deleteChat}
              >
                Delete
              </Button>
              <Button slot="close" size="sm" variant="outline">
                Cancel
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}
