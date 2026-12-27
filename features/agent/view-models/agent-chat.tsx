"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import {
  createPreviewTurn,
  getConversationTitle,
  type AgentConversation,
} from "@/features/agent/models/conversation";

function useChatState() {
  const [conversations, setConversations] = useState<AgentConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const conversation = conversations.find(({ id }) => id === activeId);

  function sendMessage(value: string, conversationId?: string, context?: string) {
    const prompt = value.trim();
    if (!prompt) return;

    const turn = createPreviewTurn(prompt, context);

    if (conversationId) {
      setConversations((current) => current.map((chat) =>
        chat.id === conversationId ? { ...chat, turns: [...chat.turns, turn] } : chat,
      ));
      return;
    }

    const id = turn.id;
    const next = { id, title: getConversationTitle(prompt), turns: [turn] };
    setConversations((current) => [next, ...current]);
    setActiveId(id);
  }

  function renameConversation(id: string, value: string) {
    const title = value.trim();
    if (!title) return;

    setConversations((current) => current.map((chat) =>
      chat.id === id ? { ...chat, title } : chat,
    ));
  }

  function deleteConversation(id: string) {
    setConversations((current) => current.filter((chat) => chat.id !== id));
    setActiveId((current) => current === id ? null : current);
  }

  return {
    conversation,
    conversations,
    selectConversation: setActiveId,
    sendMessage,
    renameConversation,
    deleteConversation,
  };
}

const AgentChatContext = createContext<ReturnType<typeof useChatState> | null>(null);

export function AgentChatProvider({ children }: { children: ReactNode }) {
  return <AgentChatContext.Provider value={useChatState()}>{children}</AgentChatContext.Provider>;
}

export function useAgentChat() {
  const chat = useContext(AgentChatContext);
  if (!chat) throw new Error("Agent chat requires an AgentChatProvider.");
  return chat;
}
