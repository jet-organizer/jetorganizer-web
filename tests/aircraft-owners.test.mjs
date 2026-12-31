import assert from "node:assert/strict";
import test from "node:test";
import { navigationFor } from "./fixtures/dashboard.mjs";
import { readAircraftOwner } from "../features/accounts/models/new-account.ts";
import { aircraftOwnersPath, aircraftUsersPath, getDashboardSectionPath } from "../features/dashboard/navigation.ts";

const accountId = "00000000-0000-4000-8000-000000000001";
function parse(overrides = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    account_id: accountId,
    account_type: "Company",
    company_name: " QA Vega ",
    contact_email: "qa@example.com",
    contact_first_name: "Test",
    contact_last_name: "Vega",
    phone_country_code: "US",
    phone: "2025550147",
    ...overrides,
  })) form.set(key, value);
  return readAircraftOwner(form);
}

test("owner names and billing details are derived without relying on preview text", () => {
  const { details, accountId: selected } = parse({
    account_name_preview: "Stale", billing_same_as_address: "on", address_line_1: "123 QA Street",
    city: "Miami", billing_city: "Old city", brand_color: "#abcdef",
  });
  assert.equal(selected, accountId);
  assert.equal(details.aircraft_owner_name, "QA Vega");
  assert.equal(details.billing_address_line_1, "123 QA Street");
  assert.equal(details.billing_city, "Miami");
  assert.equal(details.brand_color, "#ABCDEF");
  assert.equal(details.phone_international_number, "+12025550147");
});

test("a person keeps a separate contact and billing address", () => {
  const { details } = parse({
    account_type: "Person", first_name: "Sam", last_name: "Lee", city: "Dallas", billing_city: "Austin",
  });
  assert.equal(details.aircraft_owner_name, "Sam Lee");
  assert.equal(details.company_name, null);
  assert.equal(details.contact_last_name, "Vega");
  assert.equal(details.billing_city, "Austin");
});

test("invalid account, name, contact details, color and logo are rejected", () => {
  for (const overrides of [
    { account_id: "" }, { account_id: "invalid" }, { company_name: " " }, { account_type: "Person" },
    { contact_email: "bad" }, { contact_first_name: " " }, { phone: "123" }, { brand_color: "#123" },
    { logo: new File(["test"], "logo.svg", { type: "image/svg+xml" }) },
    { logo: new File([new Uint8Array(768 * 1024 + 1)], "logo.png", { type: "image/png" }) },
  ]) assert.ok(parse(overrides).error);
});

test("owner navigation follows account settings without replacing the general Users directory", () => {
  for (const menu of ["owners", "users", "hidden"]) {
    const links = navigationFor({ ownerMenu: menu, showUsers: true }).links.map(({ href }) => href);
    assert.equal(links.includes(aircraftOwnersPath), menu === "owners");
    assert.equal(links.includes(aircraftUsersPath), menu === "users");
    assert.ok(links.includes("/app/accounts/users"));
  }
  assert.equal(getDashboardSectionPath(aircraftOwnersPath + "/new"), aircraftOwnersPath);
  assert.equal(getDashboardSectionPath(aircraftOwnersPath + "/abc/edit"), aircraftOwnersPath);
});
