"use client";

import { Button, Card, Form, Kbd, TextArea } from "@heroui/react";
import { ArrowUp, Mic, Plus, Slash } from "lucide-react";
import { useId, useState } from "react";

export function AgentComposer({
  onSend,
  variant = "home",
}: {
  onSend: (message: string) => void;
  variant?: "home" | "new-chat" | "follow-up";
}) {
  const [draft, setDraft] = useState("");
  const hintId = useId();
  const compact = variant === "follow-up";

  return (
    <Form
      onSubmit={(event) => {
        event.preventDefault();
        const message = draft.trim();
        if (!message) return;
        onSend(message);
        setDraft("");
      }}
    >
      <Card className={`w-full gap-0 rounded-2xl border border-border p-2.5 shadow-none sm:p-3 ${variant === "home" ? "" : "bg-surface-secondary"}`}>
        <Card.Content>
          <TextArea
            aria-label="Message the agent"
            aria-describedby={hintId}
            fullWidth
            rows={compact ? 2 : 3}
            variant="secondary"
            placeholder={compact ? "Ask the agent a follow-up…" : "What would you like to do today?"}
            className={`resize-none border-0 bg-transparent px-2.5 text-base shadow-none ${compact ? "min-h-12" : "min-h-24 sm:min-h-28"}`}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
          />
        </Card.Content>
        <Card.Footer className="flex items-center justify-between gap-2 pt-1.5">
          <Button isIconOnly isDisabled size="sm" variant="ghost" aria-label="Attach a file">
            <Plus aria-hidden="true" />
          </Button>
          <p id={hintId} className={`items-center gap-2 text-xs text-muted ${compact ? "sr-only" : "hidden sm:flex"}`}>
            <Kbd>
              <Kbd.Abbr keyValue="shift" />
              <Kbd.Content>Enter</Kbd.Content>
            </Kbd>
            for a new line
          </p>
          <div className="flex items-center gap-0.5">
            <Button isIconOnly isDisabled size="sm" variant="ghost" aria-label="Open commands">
              <Slash aria-hidden="true" />
            </Button>
            <Button isIconOnly isDisabled size="sm" variant="ghost" aria-label="Dictate a message">
              <Mic aria-hidden="true" />
            </Button>
            <Button
              isIconOnly
              isDisabled={!draft.trim()}
              type="submit"
              size="sm"
              variant="primary"
              aria-label="Send message"
              className="ml-1 rounded-full"
            >
              <ArrowUp aria-hidden="true" />
            </Button>
          </div>
        </Card.Footer>
      </Card>
    </Form>
  );
}
