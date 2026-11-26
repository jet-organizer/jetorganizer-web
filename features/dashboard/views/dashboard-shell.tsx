"use client";

import { Breadcrumbs, Button, Popover } from "@heroui/react";
import { Bot, CircleHelp, House } from "lucide-react";
import { usePathname } from "next/navigation";
import { Suspense, useState, type CSSProperties, type ReactNode } from "react";
import { agentPath } from "@/features/agent/models/conversation";
import { AgentChatProvider } from "@/features/agent/view-models/agent-chat";
import { accountsPath, aircraftPath, dashboardLinks, newAccountPath, newAccountTitle, newAircraftPath, newAircraftTitle } from "@/features/dashboard/navigation";
import { DashboardSidebar } from "./dashboard-sidebar";

function DashboardTopbarTitle({ pathname, isAgent }: { pathname: string; isAgent: boolean }) {
  const parent = pathname === newAircraftPath ? { path: aircraftPath, title: newAircraftTitle }
    : pathname === newAccountPath ? { path: accountsPath, title: newAccountTitle }
    : null;
  const sectionPath = parent?.path ?? pathname;
  const section = dashboardLinks.find(({ href }) => href === sectionPath);
  const Icon = isAgent ? Bot : section?.icon ?? House;
  const title = isAgent ? "Agent" : section?.title ?? section?.label ?? "Home";

  if (parent) {
    return (
      <nav aria-label="Breadcrumb">
        <Breadcrumbs>
          <Breadcrumbs.Item href={parent.path}>
            <span className="inline-flex items-center gap-2">
              <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
              {title}
            </span>
          </Breadcrumbs.Item>
          <Breadcrumbs.Item>{parent.title}</Breadcrumbs.Item>
        </Breadcrumbs>
      </nav>
    );
  }

  return (
    <p className="flex min-w-0 items-center gap-2.5 text-[15px] font-medium text-foreground">
      <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
      <span className="truncate">{title}</span>
    </p>
  );
}

type DashboardShellProps = {
  children: ReactNode;
  brandColor?: string;
  logoUrl?: string;
  brandName?: string;
};

function getAccentStyle(color: string): CSSProperties {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
  return { "--accent": color, "--accent-foreground": luminance > 0.179 ? "#000" : "#fff" } as CSSProperties;
}

function DashboardShellContent({ children, brandColor, logoUrl, brandName }: DashboardShellProps) {
  const pathname = usePathname();
  const isAgent = pathname === agentPath;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div
      className={`min-h-dvh bg-background text-foreground md:grid md:grid-cols-[auto_minmax(0,1fr)] ${isAgent ? "flex h-dvh flex-col overflow-hidden" : ""}`}
      style={brandColor ? getAccentStyle(brandColor) : undefined}
    >
      <DashboardSidebar
        collapsed={sidebarCollapsed}
        onCollapsedChange={setSidebarCollapsed}
        logoUrl={logoUrl}
        brandName={brandName}
      />

      <div className={`min-w-0 bg-surface md:col-start-2 ${isAgent ? "flex min-h-0 flex-1 flex-col" : ""}`}>
        <header className={`flex h-[48px] shrink-0 items-center gap-3 border-b border-border bg-surface px-4 ${brandColor ? "border-t-2 border-t-accent" : ""}`}>
          <DashboardTopbarTitle pathname={pathname} isAgent={isAgent} />
          <Popover>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Help"
              className="ml-auto shrink-0 text-foreground"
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

        <main className={isAgent ? "min-h-0 flex-1" : "mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8"}>
          {children}
        </main>
      </div>
    </div>
  );
}

export function DashboardShell(props: DashboardShellProps) {
  return (
    <AgentChatProvider>
      <Suspense fallback={null}>
        <DashboardShellContent {...props} />
      </Suspense>
    </AgentChatProvider>
  );
}
