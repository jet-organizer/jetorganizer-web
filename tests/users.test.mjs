import assert from "node:assert/strict";
import test from "node:test";
import { navigationFor } from "./fixtures/dashboard.mjs";
import { pilotFleet, ratedAircraft, readUser, targetTypes } from "../features/users/models/directory.ts";
import { usersPath, aircraftUsersPath } from "../features/dashboard/navigation.ts";

const jet = { id: "jet", type: "jetorg", level: "superadmin", account: null, owner: null };
const account = { ...jet, type: "account", level: "admin", account: "A" };
const owner = { ...account, type: "aircraft_owner", owner: "O" };

function parse(actor, fields = {}, codes = ["financial"], editing = false) {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    first: " Test ", last: " Vega ", phone: "202 555 0147", email: "Test@EXAMPLE.com", type: actor.type, ...fields,
  })) {
    for (const item of [value].flat()) form.append(name, item);
  }
  for (const role of codes) form.append("codes", role);
  return readUser(form, actor, editing);
}

test("Pilot aircraft choices respect both the target account and owner", () => {
  const fleet = [{ account: "A", owner: "O" }, { account: "A", owner: "P" }, { account: "B", owner: "O" }];
  assert.deepEqual(pilotFleet(fleet, "A", null), fleet.slice(0, 2));
  assert.deepEqual(pilotFleet(fleet, "A", "O"), [fleet[0]]);
  assert.deepEqual(pilotFleet(fleet, "A", ""), []);
  assert.deepEqual(pilotFleet(fleet, null, null), []);
});

test("Invitations and edits accept explicit pilot assignments and reject invalid aircraft", () => {
  const id = "75b69036-df33-4bea-b01b-fc5d83f5cc04";
  const ratings = ["A320", "AT45"];
  assert.deepEqual(parse(account, { ratings, aircraft: id }, ["pilot"]).details.aircraft, [id]);
  assert.deepEqual(parse(owner, { ratings, aircraft: id, status: "active" }, ["admin", "pilot"], true).details.aircraft, [id]);
  assert.deepEqual(parse(account, { ratings, status: "active" }, ["pilot"], true).details.aircraft, []);
  assert.ok(parse(account, { aircraft: id }).error);
  assert.ok(parse(jet, { aircraft: id }, ["pilot"]).error);
  assert.ok(parse(account, { ratings, aircraft: "AM900" }, ["pilot"]).error);
});

test("Pilot ratings are required for fleet users and independent of assignments", () => {
  const ratings = ["AT45", "A320"];
  assert.deepEqual(parse(owner, { ratings }, ["pilot"]).details.ratings, ratings);
  assert.ok(parse(jet, { ratings }, ["pilot"]).error);
  assert.ok(parse(account, { ratings }, ["technician"]).error);
  for (const invalid of [[], ["AT45", "AT45"], ["a320"], [" "], ["A320/AT45"]]) {
    assert.ok(parse(account, { ratings: invalid }, ["pilot"]).error);
    assert.ok(parse(owner, { ratings: invalid, status: "active" }, ["pilot"], true).error);
  }
});

test("Removing a rating previews only affected assignments and restoring it recovers the draft", () => {
  const fleet = [{ id: "1", type: "AT45" }, { id: "2", type: "A320" }, { id: "3", type: "A320" }];
  const draft = ["1", "2"];
  assert.deepEqual(ratedAircraft(fleet, ["A320"], draft), {
    eligible: fleet.slice(1), selected: ["2"], removed: [fleet[0]],
  });
  assert.deepEqual(ratedAircraft(fleet, ["AT45", "A320"], draft).selected, draft);
  assert.deepEqual(ratedAircraft(fleet, ["B738"], draft).eligible, []);
  assert.deepEqual(ratedAircraft(fleet, [], draft).removed, fleet.slice(0, 2));
});

test("directory visibility is independent from Aircraft Users", () => {
  const hidden = navigationFor({ ownerMenu: "users", showUsers: false }).links;
  assert.ok(!hidden.some(x => x.href === usersPath));
  assert.ok(hidden.some(x => x.href === aircraftUsersPath));
  assert.ok(navigationFor({ ownerMenu: "hidden", showUsers: true }).links.some(x => x.href === usersPath));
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

test("Technician assignments need an Account manager and Account technician, but no ratings", () => {
  const id = "75b69036-df33-4bea-b01b-fc5d83f5cc04";
  const fields = { technicianAircraft: id };
  const roles = ["technician"];
  assert.deepEqual(parse(account, fields, roles).details.technicianAircraft, [id]);
  assert.ok(parse(jet, { ...fields, type: "account", account: "A" }, roles).error);
  assert.ok(parse(account, { ...fields, type: "aircraft_owner", owner: "O" }, roles).error);
  assert.ok(parse(owner, fields, roles).error);
  assert.ok(parse(account, fields, ["admin"]).error);
  for (const invalid of [[id, id.toUpperCase()], ["BAD"], [""]]) {
    assert.ok(parse(account, { technicianAircraft: invalid }, roles).error);
  }
  const draft = { status: "active", ratings: "AT45", aircraft: id };
  const mixed = ["pilot", "technician"];
  const clear = parse(account, { ...draft, editTechnicianAircraft: "true" }, mixed, true).details;
  assert.deepEqual(clear.aircraft, [id]);
  assert.deepEqual(clear.technicianAircraft, []);
  assert.ok(!("technicianAircraft" in parse(account, draft, mixed, true).details));
});

test("Only Account Superadmins grant inspector assignments within the technician fleet", () => {
  const chief = { ...account, level: "superadmin" };
  const id = "75b69036-df33-4bea-b01b-fc5d83f5cc04";
  const fields = { status: "active", technicianAircraft: id, inspectorAircraft: id };
  const roles = ["technician"];
  assert.deepEqual(parse(chief, fields, roles, true).details.inspectorAircraft, [id]);
  assert.ok(parse(account, fields, roles, true).error);
  assert.ok(parse(chief, fields, roles, false).error);
  assert.ok(parse(chief, { ...fields, technicianAircraft: [] }, roles, true).error);
  assert.ok(parse(chief, { ...fields, inspectorAircraft: [id, id] }, roles, true).error);
  assert.deepEqual(parse(chief, { ...fields, inspectorAircraft: [], editInspectorAircraft: "true" }, roles, true)
    .details.inspectorAircraft, []);
});
