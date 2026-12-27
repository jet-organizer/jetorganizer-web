import assert from "node:assert/strict";
import test from "node:test";
import { readNewAccount } from "../features/accounts/models/new-account.ts";

function parse(overrides = {}) {
  const form = new FormData();
  const fields = {
    account_type: "Company",
    company_name: "QA Orion",
    phone_country_code: "US",
    phone: "2025550147",
    contact_first_name: "Test",
    contact_last_name: "Orion",
    contact_email: "qa@example.com",
    logbook_logo_source: "Account",
    dispatch_service: "Platform",
    dispatch_plan: "Pay per use",
    landing_window_days: "90",
    total_landings: "3",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return readNewAccount(form);
}

test("company edits derive the directory name and normalize the phone and billing address", () => {
  const { account, settings } = parse({
    company_name: " QA Orion Updated ",
    account_name_preview: "QA Orion",
    city: "Dallas",
    billing_same_as_address: "on",
    billing_city: "Miami",
  });
  assert.equal(account.account_name, "QA Orion Updated");
  assert.equal(account.phone_international_number, "+12025550147");
  assert.equal(account.billing_city, "Dallas");
  assert.equal(settings.dispatch_service, "platform");
  assert.equal(settings.dispatch_plan, "pay_per_use");
  assert.equal(settings.landing_window_days, 90);
  assert.equal(settings.total_landings, 3);
});

test("person edits discard hidden company fields and retain separate billing details", () => {
  const { account } = parse({
    account_type: "Person", first_name: "Sam", last_name: "Lee", city: "Austin", billing_city: "Dallas",
  });
  assert.equal(account.account_name, "Sam Lee");
  assert.equal(account.company_name, null);
  assert.equal(account.billing_city, "Dallas");
});

test("landing totals allow zero and reject missing, fractional and out-of-range values", () => {
  assert.equal(parse({ total_landings: "0" }).settings.total_landings, 0);
  for (const invalid of ["", "-1", "1.5", "2147483648"]) {
    assert.ok(parse({ total_landings: invalid }).error);
    assert.ok(parse({ landing_window_days: invalid }).error);
  }
  assert.ok(parse({ landing_window_days: "0" }).error);
});

test("inactive landing, pilot and invoice fields cannot override the selected settings", () => {
  const { settings } = parse({
    separate_day_night: "on", takeoff_day: "2", landing_night: "0",
    sic_landing_currency: "on", can_act_as_pilot_flying: "on",
    current_invoice_number: "7", invoice_remark: "Stale remark",
  });
  assert.equal(settings.total_landings, null);
  assert.equal(settings.takeoff_day, 2);
  assert.equal(settings.landing_night, 0);
  assert.equal(settings.can_act_as_pilot_flying, false);
  assert.equal(settings.current_invoice_number, null);
  assert.equal(settings.invoice_remark, null);
});
