import {
  BookOpen,
  Building2,
  CalendarDays,
  ChartColumnIncreasing,
  CreditCard,
  Files,
  Fuel,
  House,
  Plane,
  Send,
  Settings,
  Store,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

type DashboardLink = {
  label: string;
  href: string;
  icon?: LucideIcon;
  title?: string;
};

type DashboardGroup = {
  label: string;
  items: (DashboardLink | { label: string; icon: LucideIcon; children: DashboardLink[] })[];
};

export const aircraftPath = "/app/aircraft";
export const aircraftLogbooksPath = "/app/logbooks/aircraft";
export const schedulingPath = "/app/scheduling";
export const accountsPath = "/app/accounts";
export const aircraftOwnersPath = `${accountsPath}/aircraft-owners`;
export const aircraftUsersPath = `${accountsPath}/aircraft-users`;
export type LogbookMenu = "account" | "owner" | "hidden";
export type OwnerMenu = "owners" | "users" | "hidden";

export const usersPath = "/app/accounts/users";
export const newAircraftPath = `${aircraftPath}/new`;
export const newAircraftTitle = "Add aircraft";
export const newAccountPath = `${accountsPath}/new`;
export const newAccountTitle = "Add account";

export const dashboardNavigation: DashboardGroup[] = [
  {
    label: "General",
    items: [
      { label: "Home", href: "/app", icon: House },
      { label: "Scheduling", href: schedulingPath, icon: CalendarDays },
    ],
  },
  {
    label: "Accounts",
    items: [
      { label: "Accounts", href: accountsPath, icon: Building2 },
      { label: "Aircraft Owners", href: aircraftOwnersPath, icon: Send },
      { label: "Users", href: usersPath, icon: Users },
    ],
  },
  {
    label: "Flight Ops",
    items: [
      { label: "Aircrafts", href: aircraftPath, icon: Plane },
      {
        label: "Logbooks",
        icon: BookOpen,
        children: [
          { label: "Aircraft", href: aircraftLogbooksPath, title: "Aircraft Logbooks", icon: Plane },
          {
            label: "Maintenance",
            href: "/app/logbooks/maintenance",
            title: "Maintenance Logbooks",
            icon: Wrench,
          },
        ],
      },
      { label: "Documents", href: "/app/documents", icon: Files },
    ],
  },
  {
    label: "Finance",
    items: [
      { label: "Finance", href: "/app/finance", icon: ChartColumnIncreasing },
      { label: "Payment Methods", href: "/app/finance/payment-methods", icon: CreditCard },
      { label: "Quick Expense", href: "/app/finance/quick-expense", icon: Wallet },
      { label: "Fuel Management", href: "/app/finance/fuel-management", icon: Fuel },
      { label: "Vendor/Beneficiary", href: "/app/finance/vendors", icon: Store },
    ],
  },
];

export const dashboardSettings = { label: "Settings", href: "/app/settings", icon: Settings };

export const dashboardLinks: DashboardLink[] = [
  ...dashboardNavigation.flatMap(({ items }) =>
    items.flatMap((item) =>
      "children" in item
        ? item.children.map((child) => ({ ...child, icon: child.icon ?? item.icon }))
        : [item],
    ),
  ),
  dashboardSettings,
];

const aircraftUsersLink: DashboardLink = { label: "Aircraft Users", href: aircraftUsersPath, icon: Users };

export function visibleLinks<T extends DashboardGroup["items"][number]>(items: T[], menu: OwnerMenu, showUsers = true, showAircraft = true, showScheduling = true, logbooks: LogbookMenu = "account") {
  return items.flatMap((item): (T | typeof aircraftUsersLink)[] => {
    if ("children" in item && item.label === "Logbooks") {
      if (logbooks === "hidden") return [];
      if (logbooks === "owner") return [{ ...item, children: item.children.filter(child => child.href === aircraftLogbooksPath) }];
    }
    if ("href" in item && item.href.startsWith("/app/logbooks/") &&
      (logbooks === "hidden" || (logbooks === "owner" && item.href !== aircraftLogbooksPath))) return [];
    if ("href" in item && item.href === schedulingPath && !showScheduling) return [];
    if ("href" in item && item.href === aircraftPath && !showAircraft) return [];
    if ("href" in item && (item.href === usersPath || item.href === "/app/documents") && !showUsers) return [];
    if (!("href" in item) || item.href !== aircraftOwnersPath || menu === "owners") return [item];
    return menu === "users" ? [aircraftUsersLink] : [];
  });
}

export const dashboardSections = [...dashboardLinks, aircraftUsersLink].filter(({ href }) => href !== "/app");

const revalidateOnHistory = new Set([aircraftLogbooksPath, schedulingPath, usersPath]);

// A history traversal can restore both the page and its parent layout without a
// server request. Never reveal that snapshot while checking the current scope.
export function guardDashboardHistory(browser: Window, conceal: () => void) {
  function needsAccessCheck() {
    return revalidateOnHistory.has(browser.location.pathname.replace(/\/$/, ""));
  }
  let reloading = false;

  function restore() {
    if (reloading || !needsAccessCheck()) return;
    reloading = true;
    conceal();
    browser.location.reload();
  }

  // A document frozen in the browser's back/forward cache can paint before pageshow.
  function freeze(event: PageTransitionEvent) {
    if (event.persisted && needsAccessCheck()) conceal();
  }
  function resume(event: PageTransitionEvent) {
    if (event.persisted) restore();
  }

  browser.addEventListener("popstate", restore, { capture: true });
  browser.addEventListener("pagehide", freeze);
  browser.addEventListener("pageshow", resume);
  return () => {
    browser.removeEventListener("popstate", restore, { capture: true });
    browser.removeEventListener("pagehide", freeze);
    browser.removeEventListener("pageshow", resume);
  };
}

export function getDashboardSectionPath(pathname: string) {
  if (pathname.startsWith(`${aircraftOwnersPath}/`)) return aircraftOwnersPath;
  if (pathname.startsWith(`${aircraftPath}/`)) return aircraftPath;
  if (pathname === newAccountPath || /^\/app\/accounts\/[^/]+\/edit$/.test(pathname)) return accountsPath;
  return pathname;
}
