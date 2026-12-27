"use client";

import { Button, Card, CloseButton, Dropdown, Form, TextArea } from "@heroui/react";
import { ArrowUp, Box, ChevronDown, Paperclip } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { agentPath } from "@/features/agent/models/conversation";
import { useAgentChat } from "@/features/agent/view-models/agent-chat";
import { useMessageDraft } from "@/features/agent/view-models/use-message-draft";
import { examples } from "../assistant-examples";

export function DashboardView() {
  const router = useRouter();
  const { sendMessage } = useAgentChat();
  const [showExamples, setShowExamples] = useState(true);
  const focusAfterSkill = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { draft, setDraft, submit, handleKeyDown } = useMessageDraft((message) => {
    sendMessage(message);
    router.push(agentPath);
  });

  function insertPrompt(prompt: string, fromMenu = false) {
    setDraft((current) => current.trim() ? `${current.trimEnd()}\n${prompt}` : prompt);
    // The menu restores focus to its trigger after the closing animation.
    focusAfterSkill.current = fromMenu;
    if (!fromMenu) inputRef.current?.focus();
  }

  return (
    <section aria-labelledby="assistant-heading" className="dashboard-panel home-panel">
      <div className="relative mx-auto w-full max-w-[712px]">
        <div aria-hidden="true" className="home-watermark" />
        <header className="relative mb-7 text-center">
          <h1 id="assistant-heading" className="text-xl leading-7 font-medium tracking-[-0.01em] text-foreground/90">
            Welcome to JetOrganizer
          </h1>
          <p className="mt-1.5 text-[13px] leading-5">
            Ask about your flights, maintenance, or expenses.
          </p>
        </header>

        <Form onSubmit={submit}>
          <Card className="home-composer">
            <Card.Content>
              <TextArea
                ref={inputRef}
                aria-label="Ask JetOrganizer"
                aria-describedby="message-hint"
                fullWidth
                rows={2}
                variant="secondary"
                placeholder="Ask JetOrganizer…"
                className="home-input"
                value={draft}
                onChange={(event) => setDraft(event.currentTarget.value)}
                onKeyDown={handleKeyDown}
              />
              <span id="message-hint" className="sr-only">Enter to send. Shift + Enter for a new line.</span>
            </Card.Content>
            <Card.Footer className="mt-1 gap-1">
              <Dropdown>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mr-auto gap-1.5 rounded-lg px-2 text-[13px]"
                  onFocus={() => {
                    if (focusAfterSkill.current) {
                      focusAfterSkill.current = false;
                      inputRef.current?.focus();
                    }
                  }}
                >
                  <Box aria-hidden="true" className="size-3.5" />
                  Skills
                  <ChevronDown aria-hidden="true" className="size-3" />
                </Button>
                <Dropdown.Popover placement="bottom start">
                  <Dropdown.Menu
                    aria-label="Skills"
                    onAction={(key) => {
                      const example = examples.find(({ title }) => title === key);
                      if (example) insertPrompt(example.prompt, true);
                    }}
                  >
                    {examples.map(({ icon: Icon, title }) => (
                      <Dropdown.Item key={title} id={title} textValue={title}>
                        <Icon aria-hidden="true" className="size-4" />
                        {title}
                      </Dropdown.Item>
                    ))}
                  </Dropdown.Menu>
                </Dropdown.Popover>
              </Dropdown>
              <Button isIconOnly isDisabled variant="ghost" size="sm" aria-label="Attach a file (unavailable in preview)">
                <Paperclip aria-hidden="true" />
              </Button>
              <Button
                type="submit"
                isIconOnly
                isDisabled={!draft.trim()}
                variant={draft.trim() ? "primary" : "outline"}
                size="sm"
                aria-label="Send message"
                className="rounded-full md:size-7 disabled:border-border disabled:opacity-100"
              >
                <ArrowUp aria-hidden="true" />
              </Button>
            </Card.Footer>
          </Card>
        </Form>

        {showExamples ? (
          <section aria-labelledby="examples-heading" className="mt-2">
            <div className="mb-2 flex items-center justify-between pr-3 pl-4">
              <h2 id="examples-heading" className="text-[13px]">Get started with some examples</h2>
              <CloseButton
                aria-label="Hide examples"
                className="size-8 bg-transparent text-inherit hover:bg-default"
                onPress={() => setShowExamples(false)}
              />
            </div>
            <div className="home-examples grid gap-2">
              {examples.map(({ icon: Icon, title, description, prompt }) => (
                <Button
                  key={title}
                  variant="outline"
                  className="home-example"
                  onPress={() => insertPrompt(prompt)}
                >
                  <Icon aria-hidden="true" strokeWidth={1.8} />
                  <span>
                    <span className="block font-medium text-foreground">{title}</span>
                    <span className="mt-1 block text-[12.5px] leading-[18px] font-normal">{description}</span>
                  </span>
                </Button>
              ))}
            </div>
          </section>
        ) : (
          <Button size="sm" variant="ghost" className="mt-2 text-xs" onPress={() => setShowExamples(true)}>
            Show examples
          </Button>
        )}
      </div>
    </section>
  );
}
