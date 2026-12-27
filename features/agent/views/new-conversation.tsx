import { Button } from "@heroui/react";
import { CalendarDays, ClipboardList, Mail, MousePointer2, Wrench } from "lucide-react";
import { AgentComposer } from "./agent-composer";

const suggestedPrompts = [
  { text: "Draft a flight update email", icon: Mail },
  { text: "Summarize this week's flights", icon: CalendarDays },
  { text: "List upcoming maintenance", icon: Wrench },
  { text: "Show my open tasks", icon: ClipboardList },
];

export function NewConversation({ onSend }: { onSend: (message: string) => void }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex min-h-full flex-col justify-center px-4 py-8 sm:px-6">
        <div className="mx-auto w-full max-w-[712px]">
          <div className="mb-5 flex flex-col items-center gap-4 text-center sm:mb-6">
            <MousePointer2 aria-hidden="true" className="size-5 text-(--home-secondary)" />
            <h2 className="text-xl leading-7 font-medium tracking-[-0.01em] text-foreground/90">
              How can I help today?
            </h2>
          </div>

          <AgentComposer variant="new-chat" onSend={onSend} />

          <ul aria-label="Suggested prompts" className="mt-4 flex flex-wrap justify-center gap-2">
            {suggestedPrompts.map(({ text, icon: Icon }) => (
              <li key={text} className="min-w-0">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-auto min-h-8 gap-2 rounded-full border-border px-3 py-1.5 text-left text-[13px] font-normal whitespace-normal text-(--home-secondary)"
                  onPress={() => onSend(text)}
                >
                  <Icon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.75} />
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
