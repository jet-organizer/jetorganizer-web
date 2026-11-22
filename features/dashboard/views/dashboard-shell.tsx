"use client";

import { Button, Popover } from "@heroui/react";
import { Bot, CircleHelp, House } from "lucide-react";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { agentPath } from "@/features/agent/models/conversation";
import { AgentChatProvider } from "@/features/agent/view-models/agent-chat";
import { dashboardLinks } from "@/features/dashboard/navigation";
import { DashboardSidebar } from "./dashboard-sidebar";
import "./dashboard-shell.css";

function DashboardTopbarTitle() {
  const pathname = usePathname();
  const section = dashboardLinks.find(({ href }) => href === pathname);
  const isAgent = pathname === agentPath;
  const Icon = isAgent ? Bot : section?.icon ?? House;
  const title = isAgent ? "Agent" : section?.title ?? section?.label ?? "Home";

  return (
    <p className="flex min-w-0 items-center gap-2.5 text-[15px] font-medium text-neutral-900">
      <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
      <span className="truncate">{title}</span>
    </p>
  );
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <AgentChatProvider>
      <div className="dashboard-shell min-h-dvh bg-[#FFFFFF] font-sans text-slate-950 md:grid md:grid-cols-[auto_minmax(0,1fr)]">
        <Suspense fallback={null}>
          <DashboardSidebar
            collapsed={sidebarCollapsed}
            onCollapsedChange={setSidebarCollapsed}
          />
        </Suspense>

        <div className="dashboard-pane min-w-0 md:col-start-2">
          <header className="flex h-[48px] shrink-0 items-center gap-3 border-b border-slate-200 bg-[#FFFFFF] px-4">
            <Suspense fallback={null}>
              <DashboardTopbarTitle />
            </Suspense>
            <Popover>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                aria-label="Help"
                className="ml-auto shrink-0 text-neutral-700"
              >
                <CircleHelp aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
              </Button>
              <Popover.Content placement="bottom end" className="max-w-64">
                <Popover.Dialog>
                  <Popover.Heading>Help</Popover.Heading>
                  <p className="mt-2 text-sm text-muted">
                    Use Search to find a dashboard section. Press <kbd>⌘ K</kbd> on Mac or{" "}
                    <kbd>Ctrl K</kbd> on Windows.
                  </p>
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
          </header>

          <main className="dashboard-main">{children}</main>
        </div>
      </div>
    </AgentChatProvider>
  );
}
