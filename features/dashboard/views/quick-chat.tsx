"use client";

import { Button, Card, Dropdown, Form, TextArea, ToggleButton } from "@heroui/react";
import { ArrowUp, File, Maximize2, Minimize2, Minus, MousePointer2, Plus, Scan, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useAgentChat } from "@/features/agent/view-models/agent-chat";
import { useMessageDraft } from "@/features/agent/view-models/use-message-draft";
import { examples } from "../assistant-examples";
import { dashboardLinks, visibleLinks, type LogbookMenu, type OwnerMenu } from "../navigation";
import "./quick-chat.css";

export function QuickChat({ pageContext, logbooks, showScheduling, showAircraft, showUsers, ownerMenu }: { pageContext: string; logbooks: LogbookMenu; showScheduling: boolean; showAircraft: boolean; showUsers: boolean; ownerMenu: OwnerMenu }) {
  const [state, setState] = useState<"closed" | "minimized" | "open">("closed");
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { selectConversation } = useAgentChat();

  function dismiss(next: "minimized" | "closed") {
    setState(next);
    trigger.current?.focus();
  }

  return (
    <>
      <Button
        ref={trigger}
        size="sm"
        variant="ghost"
        aria-haspopup="dialog"
        aria-controls={state === "open" ? panelId : undefined}
        aria-expanded={state === "open"}
        className="ml-auto gap-2 px-2 text-xs"
        onPress={() => {
          if (state === "open") return dismiss("minimized");
          if (state === "closed") selectConversation(null);
          setState("open");
        }}
      >
        <MousePointer2 aria-hidden="true" className="size-3.5" />
        {state === "minimized" ? "Resume chat" : "Ask JetOrganizer"}
      </Button>
      {state !== "closed" && (
        <QuickChatPanel
          ownerMenu={ownerMenu} logbooks={logbooks} showScheduling={showScheduling} showAircraft={showAircraft} showUsers={showUsers}
          pageContext={pageContext}
          id={panelId}
          minimized={state === "minimized"}
          onMinimize={() => dismiss("minimized")}
          onClose={() => dismiss("closed")}
        />
      )}
    </>
  );
}

type PanelProps = {
  ownerMenu: OwnerMenu;
  logbooks: LogbookMenu; showScheduling: boolean; showAircraft: boolean; showUsers: boolean;
  pageContext: string;
  id: string;
  minimized: boolean;
  onMinimize: () => void;
  onClose: () => void;
};

function QuickChatPanel({ pageContext, logbooks, showScheduling, showAircraft, showUsers, ownerMenu, id, minimized, onMinimize, onClose }: PanelProps) {
  const { conversation, sendMessage } = useAgentChat();
  const [expanded, setExpanded] = useState(false);
  const [selectedContext, setContext] = useState<string | null>(null);
  const context = selectedContext ?? pageContext;
  const [includeContext, setIncludeContext] = useState(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLOListElement>(null);
  const { draft, setDraft, submit, handleKeyDown } = useMessageDraft((message) => {
    sendMessage(message, conversation?.id, includeContext ? context : undefined);
    input.current?.focus();
  });
  const ResizeIcon = expanded ? Minimize2 : Maximize2;

  useEffect(() => {
    if (!minimized) input.current?.focus({ preventScroll: true });
  }, [minimized]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [conversation?.turns.length, minimized]);

  return (
    <Card
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      data-expanded={expanded}
      hidden={minimized}
      className="quick-chat"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing && !event.defaultPrevented) {
          onMinimize();
        }
      }}
    >
      <Card.Header className="h-12 shrink-0 flex-row items-center pr-1 pl-3.5 [&_button]:shrink-0">
        <h2 id={`${id}-title`} className="min-w-0 flex-1 truncate pr-2 text-sm font-medium">
          {conversation?.title ?? "New chat"}
        </h2>
        <Button isIconOnly size="sm" variant="ghost" aria-label="Minimize chat" onPress={onMinimize}>
          <Minus aria-hidden="true" />
        </Button>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          aria-label={expanded ? "Restore chat size" : "Expand chat"}
          onPress={() => setExpanded(!expanded)}
        >
          <ResizeIcon aria-hidden="true" />
        </Button>
        <Button isIconOnly size="sm" variant="ghost" aria-label="Close chat" onPress={onClose}>
          <X aria-hidden="true" />
        </Button>
      </Card.Header>

      <Card.Content className="quick-chat-body">
        {conversation ? (
          <ol ref={log} role="log" aria-label="Chat messages" className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
            {conversation.turns.map((turn) => (
              <li key={turn.id} className="space-y-3 text-[13px] leading-5 wrap-anywhere">
                <div className="ml-auto w-fit max-w-[88%] rounded-xl bg-surface-tertiary px-3 py-2">
                  {turn.context && <p className="text-xs text-(--home-secondary)">Context · {turn.context}</p>}
                  <p className="whitespace-pre-wrap"><span className="sr-only">You: </span>{turn.prompt}</p>
                </div>
                <p className="text-foreground/85"><span className="sr-only">JetOrganizer: </span>{turn.reply}</p>
              </li>
            ))}
          </ol>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="quick-chat-welcome flex min-h-full flex-col items-center justify-center px-3 py-5 text-center">
              <MousePointer2 aria-hidden="true" className="mb-3 size-4 text-(--home-secondary)" />
              <h3 className="font-medium">Try JetOrganizer</h3>
              <p className="mt-1.5 text-(--home-secondary)">Ask about your fleet or plan your next flight.</p>
              <div className="mt-4 flex max-w-[364px] flex-wrap justify-center gap-2">
                {examples.map(({ icon: Icon, title, prompt }) => (
                  <Button
                    key={title}
                    size="sm"
                    variant="outline"
                    className="quick-chat-suggestion"
                    onPress={() => {
                      setDraft((value) => value.trim() ? `${value.trimEnd()}\n${prompt}` : prompt);
                      input.current?.focus();
                    }}
                  >
                    <Icon aria-hidden="true" />
                    {title}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        )}

        <Form onSubmit={submit} className="quick-chat-form">
          {includeContext && (
            <div className="flex items-center gap-1.5 px-2 pt-1 pb-2 text-xs text-(--home-secondary)">
              <File aria-hidden="true" className="size-3.5" />
              <span className="truncate">JetOrganizer Web · {context}</span>
            </div>
          )}
          <div className="quick-chat-composer">
            <TextArea
              ref={input}
              aria-label="Message JetOrganizer"
              placeholder="Ask a question or describe a task…"
              rows={1}
              fullWidth
              variant="secondary"
              className="quick-chat-input"
              value={draft}
              onChange={(event) => setDraft(event.currentTarget.value)}
              onKeyDown={handleKeyDown}
            />
            <div className="flex items-center justify-end gap-1">
              <ToggleButton
                isIconOnly
                size="sm"
                variant="ghost"
                isSelected={includeContext}
                onChange={setIncludeContext}
                aria-label="Include page context"
                className="rounded-full aria-pressed:bg-default aria-pressed:text-foreground"
              >
                <Scan aria-hidden="true" />
              </ToggleButton>
              <Dropdown>
                <Button isIconOnly size="sm" variant="ghost" aria-label="Choose page context">
                  <Plus aria-hidden="true" />
                </Button>
                <Dropdown.Popover placement="top end" className="max-h-[min(50dvh,320px)] overflow-y-auto">
                  <Dropdown.Menu
                    aria-label="Page context"
                    onAction={(key) => {
                      setContext(String(key));
                      setIncludeContext(true);
                    }}
                  >
                    {visibleLinks(dashboardLinks, ownerMenu, showUsers, showAircraft, showScheduling, logbooks).map(({ href, label, title, icon: Icon }) => (
                      <Dropdown.Item key={href} id={title ?? label} textValue={title ?? label}>
                        {Icon && <Icon aria-hidden="true" className="size-4" />}
                        {title ?? label}
                      </Dropdown.Item>
                    ))}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
              <Button
                type="submit"
                isIconOnly
                size="sm"
                variant={draft.trim() ? "primary" : "outline"}
                aria-label="Send message"
                isDisabled={!draft.trim()}
                className="rounded-full disabled:border-border disabled:text-muted disabled:opacity-100"
              >
                <ArrowUp aria-hidden="true" />
              </Button>
            </div>
          </div>
        </Form>
      </Card.Content>
    </Card>
  );
}
