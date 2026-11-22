"use client";

import { Avatar, Button, Chip, Disclosure, Dropdown, Input, Surface, ToggleButton } from "@heroui/react";
import {
  Bot, Check, CircleCheck, Copy, CornerDownRight, EllipsisVertical, History, Pencil, ThumbsDown, ThumbsUp,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AgentTurn } from "@/features/agent/models/conversation";
import { useAgentChat } from "@/features/agent/view-models/agent-chat";
import { AgentComposer } from "./agent-composer";
import { NewConversation } from "./new-conversation";

const followUps = ["Show my tasks for this week", "Help me plan upcoming aircraft maintenance"];

function ConversationTitle({ title, onRename }: { title: string; onRename: (title: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const isEditing = draft !== null;

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      buttonRef.current?.focus();
    }
  }, [isEditing]);

  return (
    <div className="min-w-0 flex-1">
      <h1 id="conversation-title" className={isEditing ? "sr-only" : "min-w-0"}>
        {isEditing ? title : (
          <Button
            ref={buttonRef}
            variant="ghost"
            size="sm"
            aria-label={`Rename chat: ${title}`}
            className="group -ml-2 max-w-full justify-start gap-2 px-2 text-sm font-semibold text-foreground sm:text-base"
            onPress={() => setDraft(title)}
          >
            <span title={title} className="truncate">{title}</span>
            <Pencil aria-hidden="true" className="size-3.5 shrink-0 text-muted opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
          </Button>
        )}
      </h1>
      {draft !== null && (
        <Input
          ref={inputRef}
          aria-label="Chat name"
          variant="secondary"
          className="-ml-2 h-8 w-full max-w-md rounded-lg px-2 text-sm font-semibold sm:text-base"
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={(event) => {
            onRename(event.currentTarget.value);
            setDraft(null);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
            event.preventDefault();
            restoreFocus.current = true;
            if (event.key === "Enter") onRename(event.currentTarget.value);
            setDraft(null);
          }}
        />
      )}
    </div>
  );
}

function AgentActivity() {
  return (
    <Disclosure defaultExpanded className="mb-4">
      <Disclosure.Heading>
        <Button slot="trigger" variant="ghost" size="sm" className="-ml-2 px-2 text-muted">
          Agent activity
          <Disclosure.Indicator />
        </Button>
      </Disclosure.Heading>
      <Disclosure.Content>
        <Disclosure.Body className="pt-2">
          <ul className="space-y-2 text-sm text-muted">
            <li className="flex items-center gap-2.5">
              <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
              Request received
            </li>
            <li className="flex items-center gap-2.5">
              <Check aria-hidden="true" className="size-4 shrink-0" />
              Preview ready <Chip size="sm" color="success" variant="soft">Demo</Chip>
            </li>
          </ul>
        </Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}

function AgentMessage({ turn }: { turn: AgentTurn }) {
  const [copyStatus, setCopyStatus] = useState("");
  const [feedback, setFeedback] = useState<"positive" | "negative" | null>(null);

  async function copyReply() {
    try {
      await navigator.clipboard.writeText(turn.reply);
      setCopyStatus("Response copied.");
    } catch {
      setCopyStatus("Unable to copy response.");
    }
  }

  return (
    <li className="flex flex-col gap-5">
      <Surface className="max-w-[88%] self-end rounded-2xl bg-[#EDEDED] px-4 py-2.5 text-sm leading-6 text-foreground sm:max-w-[75%] sm:text-base">
        <p className="whitespace-pre-wrap wrap-anywhere"><span className="sr-only">You: </span>{turn.prompt}</p>
      </Surface>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
        <Avatar aria-hidden="true" className="row-start-2 size-8 self-start border border-border bg-background">
          <Avatar.Fallback><Bot aria-hidden="true" className="size-4 text-foreground" /></Avatar.Fallback>
        </Avatar>
        <div className="col-start-2 row-start-1">
          <AgentActivity />
        </div>
        <div className="col-start-2 row-start-2">
          <p className="text-sm leading-relaxed text-foreground sm:text-base">
            <span className="sr-only">Agent: </span>{turn.reply}
          </p>
          <div className="-ml-2 mt-2 flex flex-wrap items-center gap-0.5 text-muted">
            <Button isIconOnly size="sm" variant="ghost" aria-label="Copy response" onPress={copyReply}>
              {copyStatus === "Response copied." ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            </Button>
            <ToggleButton
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Helpful response"
              isSelected={feedback === "positive"}
              onChange={(selected) => setFeedback(selected ? "positive" : null)}
            >
              <ThumbsUp aria-hidden="true" />
            </ToggleButton>
            <ToggleButton
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Unhelpful response"
              isSelected={feedback === "negative"}
              onChange={(selected) => setFeedback(selected ? "negative" : null)}
            >
              <ThumbsDown aria-hidden="true" />
            </ToggleButton>
            <span role="status" className="text-xs">{copyStatus}</span>
          </div>
        </div>
      </div>
    </li>
  );
}

export function AgentChatView() {
  const router = useRouter();
  const { conversation, conversations, selectConversation, sendMessage, renameConversation } = useAgentChat();
  const transcriptRef = useRef<HTMLDivElement>(null);
  const turnCount = conversation?.turns.length ?? 0;

  useEffect(() => {
    const transcript = transcriptRef.current;
    if (transcript) transcript.scrollTop = turnCount > 1 ? transcript.scrollHeight : 0;
  }, [conversation?.id, turnCount]);

  function sendFollowUp(message: string) {
    sendMessage(message, conversation?.id);
  }

  return (
    <section data-agent-chat aria-labelledby="conversation-title" className="flex h-full min-h-0 flex-col">
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4 sm:px-5">
        {conversation ? (
          <ConversationTitle
            key={conversation.id}
            title={conversation.title}
            onRename={(title) => renameConversation(conversation.id, title)}
          />
        ) : (
          <h1 id="conversation-title" className="truncate text-sm font-semibold text-foreground sm:text-base">
            New conversation
          </h1>
        )}
        <div className="flex shrink-0 items-center">
          <Dropdown>
            <Button isIconOnly isDisabled={!conversations.length} size="sm" variant="ghost" aria-label="Chat history">
              <History aria-hidden="true" />
            </Button>
            <Dropdown.Popover className="max-w-72">
              <Dropdown.Menu aria-label="Chat history" onAction={(id) => selectConversation(String(id))}>
                {conversations.map(({ id, title }) => (
                  <Dropdown.Item key={id} id={id} textValue={title}>
                    <span className="truncate">{title}</span>
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
          <Dropdown>
            <Button isIconOnly size="sm" variant="ghost" aria-label="Chat options">
              <EllipsisVertical aria-hidden="true" />
            </Button>
            <Dropdown.Popover>
              <Dropdown.Menu
                aria-label="Chat options"
                onAction={(key) => key === "new-chat" ? selectConversation(null) : router.push("/dashboard")}
              >
                <Dropdown.Item id="new-chat">New chat</Dropdown.Item>
                <Dropdown.Item id="home">Back to Home</Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </div>
      </header>

      {conversation ? (
        <>
          <div ref={transcriptRef} className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
              <ol role="log" aria-label="Conversation" className="space-y-7">
                {conversation.turns.map((turn) => <AgentMessage key={turn.id} turn={turn} />)}
              </ol>
              <ul aria-label="Suggested follow-ups" className="mt-4 flex flex-col items-start gap-0.5 pl-9 sm:pl-11">
                {followUps.map((prompt) => (
                  <li key={prompt} className="max-w-full">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-auto justify-start px-2 py-1.5 text-left whitespace-normal text-muted"
                      onPress={() => sendFollowUp(prompt)}
                    >
                      <CornerDownRight aria-hidden="true" className="size-3.5 shrink-0" />
                      {prompt}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pt-2 pb-3 sm:px-6 sm:pb-4">
            <AgentComposer key={conversation.id} variant="follow-up" onSend={sendFollowUp} />
          </div>
        </>
      ) : (
        <NewConversation onSend={sendFollowUp} />
      )}
    </section>
  );
}
