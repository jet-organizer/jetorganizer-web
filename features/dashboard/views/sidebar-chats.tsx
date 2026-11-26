"use client";

import { Button, Disclosure } from "@heroui/react";
import { MessagesSquare, MessageSquare, Plus } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { agentPath } from "@/features/agent/models/conversation";
import { useAgentChat } from "@/features/agent/view-models/agent-chat";
import { DeleteChatButton } from "./delete-chat-button";
import { SidebarTooltip } from "./sidebar-tooltip";

export function SidebarChats({
  collapsed,
  onExpandSidebar,
  onNavigate,
}: {
  collapsed: boolean;
  onExpandSidebar: () => void;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { conversation, conversations, selectConversation, deleteConversation } = useAgentChat();
  const [isOpen, setIsOpen] = useState(true);
  const hasChats = conversations.length > 0;

  function openChat(id: string | null) {
    selectConversation(id);
    onNavigate();
    if (pathname !== agentPath) router.push(agentPath);
  }

  return (
    <Disclosure
      isExpanded={isOpen && !collapsed}
      onExpandedChange={(expanded) => {
        if (collapsed) onExpandSidebar();
        setIsOpen(expanded);
      }}
    >
      <div className="group/chats-header flex items-center">
        <Disclosure.Heading className="min-w-0 flex-1">
          <SidebarTooltip enabled={collapsed} label="Chats" nativeTrigger={false}>
            <Button
              slot="trigger"
              variant="ghost"
              size="sm"
              aria-label="Chats"
              className="w-full justify-start gap-2.5 overflow-hidden px-2.5 text-sm font-medium text-foreground [--button-bg-hover:var(--sidebar-item-background)] md:px-[13px]"
            >
              {collapsed ? (
                <MessagesSquare aria-hidden="true" className="size-[17px] shrink-0" strokeWidth={1.75} />
              ) : (
                <>
                  <Disclosure.Indicator />
                  <span>Chats</span>
                </>
              )}
            </Button>
          </SidebarTooltip>
        </Disclosure.Heading>
        {hasChats && !collapsed && (
          <Button
            isIconOnly
            variant="ghost"
            size="sm"
            aria-label="New chat"
            className="mr-1 size-7 shrink-0 text-muted transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/chats-header:opacity-100 pointer-fine:group-focus-within/chats-header:opacity-100"
            onPress={() => openChat(null)}
          >
            <Plus aria-hidden="true" className="size-4" strokeWidth={1.75} />
          </Button>
        )}
      </div>
      <Disclosure.Content>
        <Disclosure.Body className="space-y-1 pt-1 pr-0.5">
          {hasChats ? (
            <ul aria-label="Chats" className="space-y-0.5">
              {conversations.map(({ id, title }) => (
                <li
                  key={id}
                  data-active={pathname === agentPath && conversation?.id === id}
                  className="group/chat flex min-w-0 items-center rounded-lg hover:bg-(--sidebar-item-background) focus-within:bg-(--sidebar-item-background) data-[active=true]:bg-(--sidebar-item-background)"
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-current={pathname === agentPath && conversation?.id === id ? "page" : undefined}
                    className="min-w-0 flex-1 justify-start gap-2.5 px-2.5 text-left text-sm font-medium text-foreground [--button-bg-hover:transparent] md:px-[13px]"
                    onPress={() => openChat(id)}
                  >
                    <MessageSquare aria-hidden="true" className="size-[17px] shrink-0" strokeWidth={1.75} />
                    <span title={title} className="truncate">{title}</span>
                  </Button>
                  <DeleteChatButton title={title} onDelete={() => deleteConversation(id)} />
                </li>
              ))}
            </ul>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="w-full gap-2 rounded-full border-dashed border-border bg-surface-secondary text-sm font-medium text-foreground"
              onPress={() => openChat(null)}
            >
              <Plus aria-hidden="true" className="size-4" strokeWidth={1.75} />
              New chat
            </Button>
          )}
        </Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}
