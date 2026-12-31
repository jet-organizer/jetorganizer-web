"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useLayoutEffect, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { TestModeBar } from "@/features/test-mode/test-mode-bar";
import type { TestProfile } from "@/features/test-mode/profiles";
import { contrastingText } from "@/shared/ui/contrasting-text";
import { ModuleLoading } from "@/shared/ui/module-loading";
import { agentPath } from "@/features/agent/models/conversation";
import { AgentChatProvider } from "@/features/agent/view-models/agent-chat";
import { ChatHistory } from "@/features/agent/views/chat-history";
import { dashboardLinks, getDashboardSectionPath, guardLogbookHistory, visibleLinks, type LogbookMenu, type OwnerMenu } from "../navigation";
import { QuickChat } from "./quick-chat";
import { DashboardHelp } from "./dashboard-help";
import { DashboardSidebar } from "./dashboard-sidebar";
import "./home.css";

type DashboardShellProps = {
  children: ReactNode;
  testProfile?: TestProfile | null;
  ownerMenu?: OwnerMenu;
  logbooks?: LogbookMenu;
  showScheduling?: boolean;
  showAircraft?: boolean;
  showUsers?: boolean;
  brandColor?: string;
  logoUrl?: string;
  brandName?: string;
};

function getAccentStyle(color: string): CSSProperties {
  return { "--accent": color, "--accent-foreground": contrastingText(color) } as CSSProperties;
}

function DashboardShellContent({ children, testProfile, brandColor, logoUrl, brandName, ownerMenu = "owners", logbooks = "hidden", showScheduling = true, showAircraft = true, showUsers = true }: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const sectionPath = getDashboardSectionPath(pathname);
  const section = visibleLinks(dashboardLinks, ownerMenu, showUsers, showAircraft, showScheduling, logbooks).find(({ href }) => href === sectionPath);
  const isHome = pathname === "/app";
  const isAgent = pathname === agentPath;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div
      className={`dashboard-shell ${isHome ? "home-shell min-h-dvh" : "h-dvh overflow-hidden"}`}
      style={brandColor ? getAccentStyle(brandColor) : undefined}
    >
      <DashboardSidebar
        ownerMenu={ownerMenu} logbooks={logbooks} showScheduling={showScheduling} showAircraft={showAircraft} showUsers={showUsers}
        collapsed={sidebarCollapsed}
        onCollapsedChange={setSidebarCollapsed}
        logoUrl={logoUrl}
        brandName={brandName}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {testProfile && <TestModeBar profile={testProfile} />}
        <main className={isHome ? "flex flex-1 flex-col" : `dashboard-panel min-h-0 flex-1 ${isAgent ? "overflow-hidden" : "overflow-auto"}`}>
          {children}
        </main>
        <footer className="flex h-10 shrink-0 items-center gap-1 px-2 text-(--home-secondary) md:h-9 md:pr-3">
          <div className="flex items-center md:fixed md:bottom-0 md:left-1.5 md:z-10 md:h-9">
            <DashboardHelp placement="top start" />
          </div>
          {!isAgent && (
            <>
              <QuickChat ownerMenu={ownerMenu} logbooks={logbooks} showScheduling={showScheduling} showAircraft={showAircraft} showUsers={showUsers} pageContext={section?.title ?? section?.label ?? "Home"} />
              <ChatHistory onSelect={() => router.push(agentPath)} />
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

export function DashboardShell(props: DashboardShellProps) {
  const [restoring, setRestoring] = useState(false);
  useLayoutEffect(() => guardLogbookHistory(window, () => {
    flushSync(() => setRestoring(true));
  }), []);

  if (restoring) return <ModuleLoading label="Loading aircraft logbooks" />;

  return (
    <AgentChatProvider>
      <Suspense fallback={null}>
        <DashboardShellContent {...props} />
      </Suspense>
    </AgentChatProvider>
  );
}
