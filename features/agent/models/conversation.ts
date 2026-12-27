export const agentPath = "/app/agent";

export type AgentTurn = {
  id: string;
  prompt: string;
  context?: string;
  reply: string;
};

export type AgentConversation = {
  id: string;
  title: string;
  turns: AgentTurn[];
};

export function createPreviewTurn(prompt: string, context?: string): AgentTurn {
  return {
    id: crypto.randomUUID(),
    prompt,
    context,
    reply: "I received your request. In this preview, you can explore the conversation and activity log. When the agent is connected, its response and any changes it makes will appear here.",
  };
}

export function getConversationTitle(prompt: string) {
  const title = prompt.replace(/\s+/g, " ");
  return title.length > 64 ? `${title.slice(0, 63).trimEnd()}…` : title;
}
