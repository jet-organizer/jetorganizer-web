"use client";

import { Button, Separator } from "@heroui/react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { agentPath } from "@/features/agent/models/conversation";
import { useAgentChat } from "@/features/agent/view-models/agent-chat";
import { AgentComposer } from "@/features/agent/views/agent-composer";
import { useMeetingsDate } from "@/features/dashboard/view-models/use-meetings-date";

function Meetings() {
  const { label, changeDay } = useMeetingsDate();

  return (
    <section aria-labelledby="meetings-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="meetings-heading" className="text-lg font-semibold tracking-tight text-foreground">
          Meetings
        </h2>
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-sm text-muted first-letter:uppercase" aria-live="polite">{label}</span>
          <Button isIconOnly size="sm" variant="ghost" aria-label="Previous day" onPress={() => changeDay(-1)}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button isIconOnly size="sm" variant="ghost" aria-label="Next day" onPress={() => changeDay(1)}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="grid min-h-44 place-content-center justify-items-center gap-2 px-2 py-6 text-center sm:min-h-48">
        <h3 className="font-semibold text-foreground">No meetings</h3>
        <p className="text-sm text-muted">Connect your calendar to see your meetings for each day.</p>
        <Button isDisabled size="sm" variant="outline" className="mt-2 rounded-lg">
          Connect calendar
        </Button>
      </div>
    </section>
  );
}

function Tasks() {
  return (
    <section aria-labelledby="tasks-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="tasks-heading" className="flex items-baseline gap-2 text-lg font-semibold tracking-tight text-foreground">
          My tasks <span className="text-sm font-medium text-muted">0</span>
        </h2>
        <div className="flex items-center gap-1">
          <Button isDisabled size="sm" variant="ghost">
            View all <ArrowUpRight aria-hidden="true" />
          </Button>
          <Button isIconOnly isDisabled size="sm" variant="ghost" aria-label="New task">
            <Plus aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="grid min-h-36 place-content-center justify-items-center gap-2 px-2 py-6 text-center sm:min-h-40">
        <h3 className="font-semibold text-foreground">No tasks</h3>
        <p className="text-sm text-muted">Assigned tasks will appear here in order of due date.</p>
      </div>
    </section>
  );
}

export function DashboardView() {
  const router = useRouter();
  const { sendMessage } = useAgentChat();

  return (
    <div className="mx-auto w-full max-w-5xl">
      <section aria-labelledby="assistant-heading">
        <h1 id="assistant-heading" className="text-2xl font-semibold tracking-tight text-foreground sm:text-[1.75rem]">
          Hi. How can I help?
        </h1>
        <div className="mt-5 sm:mt-6">
          <AgentComposer onSend={(message) => {
            sendMessage(message);
            router.push(agentPath);
          }} />
        </div>
      </section>

      <div className="mt-7 sm:mt-9">
        <Meetings />
        <Separator className="mb-5" />
        <Tasks />
      </div>
    </div>
  );
}
