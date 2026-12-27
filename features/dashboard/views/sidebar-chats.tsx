"use client";

import { Button, Disclosure } from "@heroui/react";
import { MessagesSquare, MessageSquare, Plus, SquarePen } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { agentPath } from "@/features/agent/models/conversation";
import { useAgentChat } from "@/features/agent/view-models/agent-chat";
import { DeleteChatButton } from "./delete-chat-button";
import { SidebarSubmenu } from "./sidebar-submenu";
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
  const hasChats = conversations.length > 0;

  function openChat(id: string | null) {
    selectConversation(id);
    onNavigate();
    if (pathname !== agentPath) router.push(agentPath);
  }

  if (!hasChats) {
    return (
      <SidebarTooltip enabled={collapsed} label="New chat" nativeTrigger={false}>
        <Button
          aria-label="New chat"
          size="sm"
          variant="ghost"
          className="selection-item sidebar-item"
          onPress={() => openChat(null)}
        >
          <SquarePen aria-hidden="true" strokeWidth={1.75} />
          {!collapsed && "New chat"}
        </Button>
      </SidebarTooltip>
    );
  }

  return (
    <SidebarSubmenu
      label="Chats"
      icon={MessagesSquare}
      collapsed={collapsed}
      onExpandSidebar={onExpandSidebar}
      hasActiveChild={pathname === agentPath && Boolean(conversation)}
      defaultExpanded
      action={
        <Button
          isIconOnly
          variant="ghost"
          size="sm"
          aria-label="New chat"
          className="mr-1 size-7 shrink-0 text-muted transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover/submenu:opacity-100 pointer-fine:group-focus-within/submenu:opacity-100"
          onPress={() => openChat(null)}
        >
          <Plus aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </Button>
      }
    >
      <Disclosure.Body className="space-y-1 pt-1 pr-0.5">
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
      </Disclosure.Body>
    </SidebarSubmenu>
  );
}
