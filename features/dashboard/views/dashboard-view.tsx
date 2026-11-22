"use client";

import { Button, Card, Kbd, Separator, TextArea } from "@heroui/react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Mic, Plus, Slash } from "lucide-react";
import { useMeetingsDate } from "@/features/dashboard/view-models/use-meetings-date";

function AssistantComposer() {
  return (
    <Card className="mt-5 gap-0 rounded-2xl border border-border p-2.5 shadow-none sm:mt-6 sm:p-3">
      <Card.Content>
        <TextArea
          aria-label="Message the assistant"
          aria-describedby="assistant-draft-hint"
          fullWidth
          rows={3}
          variant="secondary"
          placeholder="What would you like to do today?"
          className="min-h-24 resize-none border-0 bg-transparent px-2.5 text-base shadow-none sm:min-h-28"
        />
      </Card.Content>
      <Card.Footer className="flex items-center justify-between gap-2 pt-1.5">
        <Button isIconOnly isDisabled size="sm" variant="ghost" aria-label="Attach a file">
          <Plus aria-hidden="true" />
        </Button>
        <p id="assistant-draft-hint" className="hidden items-center gap-2 text-xs text-muted sm:flex">
          <Kbd>
            <Kbd.Abbr keyValue="shift" />
            <Kbd.Content>Enter</Kbd.Content>
          </Kbd>
          for a new line
        </p>
        <div className="flex items-center gap-0.5">
          <Button isIconOnly isDisabled size="sm" variant="ghost" aria-label="Open commands">
            <Slash aria-hidden="true" />
          </Button>
          <Button isIconOnly isDisabled size="sm" variant="ghost" aria-label="Dictate a message">
            <Mic aria-hidden="true" />
          </Button>
        </div>
      </Card.Footer>
    </Card>
  );
}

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
  return (
    <div className="mx-auto w-full max-w-5xl">
      <section aria-labelledby="assistant-heading">
        <h1 id="assistant-heading" className="text-2xl font-semibold tracking-tight text-foreground sm:text-[1.75rem]">
          Hi. How can I help?
        </h1>
        <AssistantComposer />
      </section>

      <div className="mt-7 sm:mt-9">
        <Meetings />
        <Separator className="mb-5" />
        <Tasks />
      </div>
    </div>
  );
}
