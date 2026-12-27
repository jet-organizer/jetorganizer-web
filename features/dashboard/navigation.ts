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
      { label: "Aircraft Owners", href: "/app/accounts/aircraft-owners", icon: Send },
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

export const dashboardSections = dashboardLinks.filter(({ href }) => href !== "/app");

export function getDashboardSectionPath(pathname: string) {
  if (pathname === newAircraftPath) return aircraftPath;
  if (pathname === newAccountPath || /^\/app\/accounts\/[^/]+\/edit$/.test(pathname)) return accountsPath;
  return pathname;
}
