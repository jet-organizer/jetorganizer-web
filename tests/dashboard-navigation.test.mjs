import assert from "node:assert/strict";
import test from "node:test";
import { dashboardSections, financePathsFor } from "../features/dashboard/navigation.ts";
import { navigationFor } from "./fixtures/dashboard.mjs";

const all = ["Finance", "Payment Methods", "Quick Expense", "Fuel Management", "Vendor/Beneficiary"];

function checkFinance(type, roles, expected) {
  const { groups, links } = navigationFor({ financePaths: financePathsFor(type, roles) });
  const finance = groups.find(group => group.label === "Finance");
  const description = JSON.stringify({ type, roles });
  assert.equal(Boolean(finance), expected.length > 0, description);
  assert.deepEqual(finance?.items.map(item => item.label) ?? [], expected, description);
  assert.deepEqual(links.filter(link => link.href.startsWith("/app/finance")).map(link => link.label), expected, description);
  assert.ok(groups.every(group => group.items.length > 0));
  assert.ok(links.some(link => link.href === "/app"));
  assert.ok(links.some(link => link.href === "/app/settings"));
}

test("Account Finance overrides apply per link, independently of role order", () => {
  for (const [roles, expected] of [
    [[], all],
    [["technician"], all],
    [["pilot"], ["Quick Expense"]],
    [["dispatcher"], []],
    [["pilot", "dispatcher"], ["Quick Expense"]],
    [["pilot", "financial"], ["Finance", "Payment Methods", "Quick Expense"]],
    [["dispatcher", "financial"], ["Finance", "Payment Methods"]],
    [["dispatcher", "superadmin"], ["Fuel Management", "Vendor/Beneficiary"]],
    [["pilot", "superadmin"], ["Quick Expense", "Fuel Management", "Vendor/Beneficiary"]],
    [["dispatcher", "pilot", "superadmin", "financial"], all],
  ]) {
    checkFinance("account", roles, expected);
    checkFinance("account", [...roles].reverse(), expected);
  }
});

test("Aircraft Owner has only Finance and JetOrg has no Finance destinations", () => {
  for (const roles of [[], ["superadmin"], ["pilot", "financial"], ["dispatcher", "financial"]]) {
    checkFinance("aircraft_owner", roles, ["Finance"]);
    checkFinance("jetorg", roles, []);
  }
  for (const roles of [["pilot"], ["dispatcher"], ["pilot", "dispatcher"], ["dispatcher", "superadmin"]]) {
    checkFinance("aircraft_owner", roles, []);
  }
});

test("failed role reads hide Finance without removing the placeholder routes or changing other menus", () => {
  for (const type of ["account", "aircraft_owner", "jetorg"]) checkFinance(type, null, []);
  const { groups } = navigationFor({ financePaths: financePathsFor("account", null) });
  assert.deepEqual(groups.map(group => group.label), ["General", "Accounts"]);
  assert.deepEqual(dashboardSections.filter(link => link.href.startsWith("/app/finance")).map(link => link.label), all);
});

test("role changes and independent sessions do not mutate the shared navigation", () => {
  const account = navigationFor({ financePaths: financePathsFor("account", ["pilot"]) });
  checkFinance("account", ["dispatcher"], []);
  checkFinance("aircraft_owner", ["financial"], ["Finance"]);
  checkFinance("account", [], all);
  assert.deepEqual(account.groups.find(group => group.label === "Finance").items.map(item => item.label), ["Quick Expense"]);
});
