import { Avatar, Button } from "@heroui/react";
import { Bot, CalendarDays, ClipboardList, Mail, Wrench } from "lucide-react";
import { AgentComposer } from "./agent-composer";

const suggestedPrompts = [
  { text: "Draft a flight update email", icon: Mail, color: "bg-pink-700" },
  { text: "Summarize this week's flights", icon: CalendarDays, color: "bg-sky-700" },
  { text: "List upcoming maintenance", icon: Wrench, color: "bg-amber-700" },
  { text: "Show my open tasks", icon: ClipboardList, color: "bg-emerald-700" },
];

export function NewConversation({ onSend }: { onSend: (message: string) => void }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex min-h-full flex-col justify-center px-4 py-8 sm:px-6 sm:pt-16">
        <div className="mx-auto w-full max-w-2xl">
          <div className="mb-5 flex flex-col items-center gap-4 text-center sm:mb-6">
            <Avatar aria-hidden="true" className="size-14 border border-border bg-surface-secondary sm:size-16">
              <Avatar.Fallback>
                <Bot aria-hidden="true" className="size-7 text-foreground" strokeWidth={1.5} />
              </Avatar.Fallback>
            </Avatar>
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              How can I help today?
            </h2>
          </div>

          <AgentComposer variant="new-chat" onSend={onSend} />

          <ul aria-label="Suggested prompts" className="mt-3 grid gap-1 sm:grid-cols-2 sm:gap-x-3">
            {suggestedPrompts.map(({ text, icon: Icon, color }) => (
              <li key={text} className="min-w-0">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-auto w-full justify-start gap-2.5 px-2.5 py-1.5 text-left whitespace-normal text-foreground"
                  onPress={() => onSend(text)}
                >
                  <span className={`grid size-6 shrink-0 place-items-center rounded-md text-white ${color}`}>
                    <Icon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                  </span>
                  {text}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
