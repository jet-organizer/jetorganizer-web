"use client";

import { Button } from "@heroui/react";
import { Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { dashboardNavigation, getDashboardSectionPath, visibleLinks, type LogbookMenu, type OwnerMenu } from "@/features/dashboard/navigation";
import { AccountBrand } from "@/features/settings/views/account-brand";
import { DashboardSearch } from "./dashboard-search";
import { SidebarChats } from "./sidebar-chats";
import { SidebarSubmenu } from "./sidebar-submenu";
import { SidebarTooltip } from "./sidebar-tooltip";

const sidebarLabelClass = "shrink-0 md:group-data-[collapsed=true]/sidebar:opacity-0 motion-safe:md:transition-opacity motion-safe:md:duration-150";

export function DashboardSidebar({
  ownerMenu,
  logbooks, showScheduling, showAircraft, showUsers,
  collapsed,
  onCollapsedChange,
  logoUrl,
  brandName,
}: {
  ownerMenu: OwnerMenu;
  logbooks: LogbookMenu; showScheduling: boolean; showAircraft: boolean; showUsers: boolean;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  logoUrl?: string;
  brandName?: string;
}) {
  const pathname = usePathname();
  const showHeaderSearch = !collapsed;
  const sectionPath = getDashboardSectionPath(pathname);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const collapseLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";

  return (
    <aside
      data-collapsed={collapsed}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen && event.target instanceof Node && event.currentTarget.contains(event.target)) {
          setMenuOpen(false);
          menuButton.current?.focus();
        }
      }}
      className={`group/sidebar max-h-dvh shrink-0 overflow-y-auto bg-(--sidebar-background) px-3 py-3 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:self-start md:overflow-hidden md:px-2.5 md:pt-4 md:pb-9 md:whitespace-nowrap motion-safe:md:transition-[width] motion-safe:md:duration-[220ms] motion-safe:md:ease-in-out ${collapsed ? "md:w-16" : "md:w-[244px]"}`}
    >
      <div className="relative flex items-center justify-between md:mb-2.5 md:shrink-0 md:justify-end md:pe-1.5">
        <div className={`${sidebarLabelClass} md:pointer-events-none md:absolute md:left-1.5 ${showHeaderSearch ? "max-w-[calc(100%-76px)] overflow-hidden [&_img]:max-w-full" : ""}`}>
          <AccountBrand logoUrl={logoUrl} name={brandName} />
        </div>
        {showHeaderSearch && (
          <DashboardSearch ownerMenu={ownerMenu} logbooks={logbooks} showScheduling={showScheduling} showAircraft={showAircraft} showUsers={showUsers} compact={false} iconOnly onNavigate={() => setMenuOpen(false)} />
        )}
        <SidebarTooltip enabled={collapsed} label={collapseLabel} nativeTrigger={false}>
          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            aria-label={collapseLabel}
            aria-expanded={!collapsed}
            aria-controls="dashboard-navigation"
            className="relative hidden shrink-0 text-muted [--button-bg-hover:var(--sidebar-item-background)] md:inline-flex"
            onPress={() => onCollapsedChange(!collapsed)}
          >
            <CollapseIcon aria-hidden="true" className="size-[17px]" strokeWidth={1.75} />
          </Button>
        </SidebarTooltip>
        <Button
          isIconOnly
          variant="ghost"
          ref={menuButton}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="dashboard-navigation"
          className="[--button-bg-hover:var(--sidebar-item-background)] md:hidden"
          onPress={() => {
            if (!menuOpen && collapsed) onCollapsedChange(false);
            setMenuOpen(!menuOpen);
          }}
        >
          {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </Button>
      </div>

      <nav
        id="dashboard-navigation"
        aria-label="Dashboard navigation"
        className={`${menuOpen ? "flex" : "hidden"} flex-col max-md:selection-panel max-md:mx-auto max-md:mt-2 max-md:max-h-[calc(100dvh-76px)] max-md:overflow-y-auto max-md:px-1 max-md:py-2 md:flex md:min-h-0 md:flex-1`}
      >
        <div className="space-y-4 md:min-h-0 md:flex-1 md:overflow-x-hidden md:overflow-y-auto md:pb-3">
          {!showHeaderSearch && (
            <DashboardSearch ownerMenu={ownerMenu} logbooks={logbooks} showScheduling={showScheduling} showAircraft={showAircraft} showUsers={showUsers} compact={collapsed} onNavigate={() => setMenuOpen(false)} />
          )}
          {dashboardNavigation.map(({ label, items }) => (
            <div key={label}>
              <p className="mb-1 h-4 overflow-hidden px-2.5 text-xs leading-4 font-medium text-(--home-secondary) md:group-data-[collapsed=true]/sidebar:h-0 md:group-data-[collapsed=true]/sidebar:opacity-0 motion-safe:md:transition-[height,opacity] motion-safe:md:duration-[220ms] motion-safe:md:ease-in-out">
                {label}
              </p>
              <ul>
                {visibleLinks(items, ownerMenu, showUsers, showAircraft, showScheduling, logbooks).map((item) => (
                  <li key={item.label}>
                    {"children" in item ? (
                      <SidebarSubmenu
                        key={pathname}
                        label={item.label}
                        icon={item.icon}
                        hasActiveChild={item.children.some(({ href }) => href === pathname)}
                        collapsed={collapsed}
                        onExpandSidebar={() => onCollapsedChange(false)}
                      >
                        <ul aria-label={item.label} className="ml-6 space-y-0.5 border-l border-border pl-3">
                          {item.children.map(({ href, label }) => (
                            <li key={href}>
                              <Link
                                href={href}
                                aria-current={pathname === href ? "page" : undefined}
                                className="flex min-h-10 items-center rounded-lg px-2.5 text-[15px] leading-5 font-medium text-foreground transition-colors hover:bg-(--sidebar-item-background) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus aria-[current=page]:bg-(--sidebar-item-background) aria-[current=page]:text-foreground md:min-h-[29px] md:px-[13px] md:text-[13.5px] md:text-(--home-secondary)"
                                onNavigate={() => setMenuOpen(false)}
                              >
                                {label}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </SidebarSubmenu>
                    ) : (
                      <SidebarTooltip enabled={collapsed} label={item.label}>
                        <Link
                          href={item.href}
                          aria-current={pathname === item.href ? "page" : sectionPath === item.href ? "location" : undefined}
                          className="selection-item sidebar-item"
                          onNavigate={() => setMenuOpen(false)}
                        >
                          {item.icon && <item.icon aria-hidden="true" strokeWidth={1.75} />}
                          <span className={sidebarLabelClass}>{item.label}</span>
                        </Link>
                      </SidebarTooltip>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <SidebarChats
            collapsed={collapsed}
            onExpandSidebar={() => onCollapsedChange(false)}
            onNavigate={() => setMenuOpen(false)}
          />
        </div>
      </nav>
    </aside>
  );
}
