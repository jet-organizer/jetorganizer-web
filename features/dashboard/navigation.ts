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
import type { UserType } from "@/features/users/models/directory";

export type DashboardLink = {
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

const finance = {
  overview: "/app/finance",
  payments: "/app/finance/payment-methods",
  expense: "/app/finance/quick-expense",
  fuel: "/app/finance/fuel-management",
  vendors: "/app/finance/vendors",
};

// Bubble evaluates each link independently. A failed lookup is not a role-free account.
export function financePathsFor(type: UserType, roles: readonly string[] | null): string[] {
  if (!roles || type === "jetorg") return [];
  const pilot = roles.includes("pilot");
  const dispatcher = roles.includes("dispatcher");
  const unrestricted = !pilot && !dispatcher;
  const showFinance = unrestricted || roles.includes("financial");
  if (type === "aircraft_owner") return showFinance ? [finance.overview] : [];

  return [
    ...(showFinance ? [finance.overview, finance.payments] : []),
    ...(!dispatcher || pilot ? [finance.expense] : []),
    ...(unrestricted || roles.includes("superadmin") ? [finance.fuel, finance.vendors] : []),
  ];
}

const dashboardNavigation: DashboardGroup[] = [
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
      { label: "Finance", href: finance.overview, icon: ChartColumnIncreasing },
      { label: "Payment Methods", href: finance.payments, icon: CreditCard },
      { label: "Quick Expense", href: finance.expense, icon: Wallet },
      { label: "Fuel Management", href: finance.fuel, icon: Fuel },
      { label: "Vendor/Beneficiary", href: finance.vendors, icon: Store },
    ],
  },
];

export const dashboardSettings = { label: "Settings", href: "/app/settings", icon: Settings };

function flattenLinks(groups: DashboardGroup[]): DashboardLink[] {
  const links = groups.flatMap(({ items }) =>
    items.flatMap((item) =>
      "children" in item
        ? item.children.map((child) => ({ ...child, icon: child.icon ?? item.icon }))
        : [item],
    ),
  );
  return [...links, dashboardSettings];
}

const aircraftUsersLink: DashboardLink = { label: "Aircraft Users", href: aircraftUsersPath, icon: Users };

export type DashboardAccess = {
  ownerMenu: OwnerMenu;
  logbooks: LogbookMenu;
  showUsers: boolean;
  showAircraft: boolean;
  showScheduling: boolean;
  financePaths: readonly string[];
};

export function getDashboardNavigation(access: DashboardAccess) {
  const groups = dashboardNavigation.map(({ label, items }) => {
    const visible = items.flatMap((item): DashboardGroup["items"] => {
      if ("children" in item) {
        if (access.logbooks === "hidden") return [];
        if (access.logbooks === "owner") {
          return [{ ...item, children: item.children.filter(child => child.href === aircraftLogbooksPath) }];
        }
        return [item];
      }
      if (item.href.startsWith("/app/finance") && !access.financePaths.includes(item.href)) return [];
      if (item.href === schedulingPath && !access.showScheduling) return [];
      if (item.href === aircraftPath && !access.showAircraft) return [];
      if ((item.href === usersPath || item.href === "/app/documents") && !access.showUsers) return [];
      if (item.href !== aircraftOwnersPath || access.ownerMenu === "owners") return [item];
      return access.ownerMenu === "users" ? [aircraftUsersLink] : [];
    });
    return { label, items: visible };
  }).filter(({ items }) => items.length > 0);
  return { groups, links: flattenLinks(groups) };
}

export type DashboardNavigation = ReturnType<typeof getDashboardNavigation>;

export const dashboardSections = [...flattenLinks(dashboardNavigation), aircraftUsersLink].filter(({ href }) => href !== "/app");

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
