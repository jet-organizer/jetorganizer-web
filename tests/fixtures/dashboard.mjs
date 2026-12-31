import { getDashboardNavigation } from "../../features/dashboard/navigation.ts";

export function navigationFor(overrides) {
  return getDashboardNavigation({
    ownerMenu: "hidden",
    logbooks: "hidden",
    showUsers: false,
    showAircraft: false,
    showScheduling: false,
    financePaths: [],
    ...overrides,
  });
}
