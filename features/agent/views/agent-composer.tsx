"use client";

import { Button, Card, Form, Kbd, TextArea } from "@heroui/react";
import { ArrowUp, Mic, Plus, Slash } from "lucide-react";
import { useId } from "react";
import { useMessageDraft } from "../view-models/use-message-draft";

export function AgentComposer({
  onSend,
  variant,
}: {
  onSend: (message: string) => void;
  variant: "new-chat" | "follow-up";
}) {
  const { draft, setDraft, submit, handleKeyDown } = useMessageDraft(onSend);
  const hintId = useId();
  const compact = variant === "follow-up";

  return (
    <Form onSubmit={submit}>
      <Card className="home-composer">
        <Card.Content>
          <TextArea
            aria-label="Message the agent"
            aria-describedby={hintId}
            fullWidth
            rows={compact ? 2 : 3}
            variant="secondary"
            placeholder={compact ? "Ask the agent a follow-up…" : "What would you like to do today?"}
            className={`home-input ${compact ? "min-h-12" : "min-h-16"}`}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={handleKeyDown}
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
              variant={draft.trim() ? "primary" : "outline"}
              aria-label="Send message"
              className="ml-1 rounded-full disabled:border-border disabled:opacity-100"
            >
              <ArrowUp aria-hidden="true" />
            </Button>
          </div>
        </Card.Footer>
      </Card>
    </Form>
  );
}
