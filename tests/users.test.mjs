import assert from "node:assert/strict";
import test from "node:test";
import { readUser, targetTypes } from "../features/users/models/directory.ts";
import { dashboardLinks, visibleLinks, usersPath, aircraftUsersPath } from "../features/dashboard/navigation.ts";

const jet = { id: "jet", type: "jetorg", level: "superadmin", account: null, owner: null };
const account = { ...jet, type: "account", level: "admin", account: "A" };
const owner = { ...account, type: "aircraft_owner", owner: "O" };

function parse(actor, fields = {}, codes = ["financial"], editing = false) {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    first: " Test ", last: " Vega ", phone: "202 555 0147", email: "Test@EXAMPLE.com", type: actor.type, ...fields,
  })) form.set(name, value);
  for (const role of codes) form.append("codes", role);
  return readUser(form, actor, editing);
}

test("directory visibility is independent from Aircraft Users", () => {
  const hidden = visibleLinks(dashboardLinks, "users", false);
  assert.ok(!hidden.some(x => x.href === usersPath));
  assert.ok(hidden.some(x => x.href === aircraftUsersPath));
  assert.ok(visibleLinks(dashboardLinks, "hidden", true).some(x => x.href === usersPath));
});

test("invitation types and organization follow the creator", () => {
  assert.deepEqual(targetTypes("jetorg"), ["jetorg", "account"]);
  assert.deepEqual(targetTypes("account"), ["account", "aircraft_owner"]);
  assert.deepEqual(targetTypes("aircraft_owner"), ["aircraft_owner"]);
  assert.ok(parse(jet, { type: "account" }).error);
  assert.ok(parse(account, { type: "jetorg" }).error);
  assert.ok(parse(account, { type: "aircraft_owner" }).error);
  assert.ok(parse(owner, { type: "account" }).error);
  const input = parse(owner, { account: "B", owner: "fake" }, ["financial", "technician"]);
  assert.equal(input.details.account, "A");
  assert.equal(input.details.owner, "O");
  assert.deepEqual(input.details.codes, ["financial", "technician"]);
  assert.equal(input.details.phone, "+12025550147");
  assert.equal(input.email, "test@example.com");
});

test("decline privilege escalation, blank names, invalid contact fields and missing roles", () => {
  assert.ok(parse(account, {}, ["admin", "superadmin"]).error);
  assert.ok(parse({ ...account, level: "reader" }).error);
  assert.ok(parse({ ...account, level: "denied" }).error);
  assert.ok(parse(account, {}, []).error);
  for (const fields of [{ first: " " }, { last: " " }, { phone: "1" }, { email: "bad" }]) {
    assert.ok(parse(jet, fields).error);
  }
});

test("editing cannot transfer an identity or replace its email", () => {
  const { details } = parse(account, { type: "jetorg", status: "inactive", account: "B" }, ["admin"], true);
  assert.equal(details.status, "inactive");
  for (const field of ["type", "account", "owner", "email"]) assert.ok(!(field in details));
});
