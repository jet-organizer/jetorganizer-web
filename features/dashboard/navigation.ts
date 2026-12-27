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
      { label: "Scheduling", href: "/app/scheduling", icon: CalendarDays },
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
          { label: "Aircraft", href: "/app/logbooks/aircraft", title: "Aircraft Logbooks", icon: Plane },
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
      if (logbooks === "owner") return [{ ...item, children: item.children.filter(child => child.href === "/app/logbooks/aircraft") }];
    }
    if ("href" in item && item.href.startsWith("/app/logbooks/") &&
      (logbooks === "hidden" || (logbooks === "owner" && item.href !== "/app/logbooks/aircraft"))) return [];
    if ("href" in item && item.href === "/app/scheduling" && !showScheduling) return [];
    if ("href" in item && item.href === aircraftPath && !showAircraft) return [];
    if ("href" in item && (item.href === usersPath || item.href === "/app/documents") && !showUsers) return [];
    if (!("href" in item) || item.href !== aircraftOwnersPath || menu === "owners") return [item];
    return menu === "users" ? [aircraftUsersLink] : [];
  });
}

export const dashboardSections = [...dashboardLinks, aircraftUsersLink].filter(({ href }) => href !== "/app");

export function getDashboardSectionPath(pathname: string) {
  if (pathname.startsWith(`${aircraftOwnersPath}/`)) return aircraftOwnersPath;
  if (pathname.startsWith(`${aircraftPath}/`)) return aircraftPath;
  if (pathname === newAccountPath || /^\/app\/accounts\/[^/]+\/edit$/.test(pathname)) return accountsPath;
  return pathname;
}
