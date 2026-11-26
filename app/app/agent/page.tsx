import type { Metadata } from "next";
import { AgentChatView } from "@/features/agent/views/agent-chat-view";

export const metadata: Metadata = { title: "Agent | JetOrganizer" };

export default function AgentPage() {
  return <AgentChatView />;
}
