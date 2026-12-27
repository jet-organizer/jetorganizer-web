"use client";

import { Button, Dropdown } from "@heroui/react";
import { History } from "lucide-react";
import { useAgentChat } from "../view-models/agent-chat";

export function ChatHistory({ onSelect }: { onSelect?: () => void }) {
  const { conversations, selectConversation } = useAgentChat();

  return (
    <Dropdown>
      <Button isIconOnly isDisabled={!conversations.length} size="sm" variant="ghost" aria-label="Chat history">
        <History aria-hidden="true" />
      </Button>
      <Dropdown.Popover className="max-w-72">
        <Dropdown.Menu
          aria-label="Chat history"
          onAction={(id) => {
            selectConversation(String(id));
            onSelect?.();
          }}
        >
          {conversations.map(({ id, title }) => (
            <Dropdown.Item key={id} id={id} textValue={title}>
              <span className="truncate">{title}</span>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
