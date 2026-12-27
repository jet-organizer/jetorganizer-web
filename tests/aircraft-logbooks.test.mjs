import test from "node:test";
import assert from "node:assert/strict";
import { dashboardNavigation, dashboardLinks, visibleLinks } from "../features/dashboard/navigation.ts";

test("Logbook submenu, search and chat agree independently of schedule preview", () => {
  const items = dashboardNavigation.find(group => group.label === "Flight Ops").items;
  for (const [menu, expected] of [
    ["hidden", []],
    ["owner", ["/app/logbooks/aircraft"]],
    ["account", ["/app/logbooks/aircraft", "/app/logbooks/maintenance"]],
  ]) {
    const links = visibleLinks(dashboardLinks, "hidden", false, false, true, menu);
    assert.deepEqual(links.map(x => x.href).filter(x => x.startsWith("/app/logbooks/")), expected);
    const group = visibleLinks(items, "hidden", false, false, true, menu).find(x => x.label === "Logbooks");
    assert.deepEqual(group?.children.map(x => x.href) ?? [], expected);
  }
});
