import assert from "node:assert/strict";
import test from "node:test";
import { isLocalRequest, isTestAdmin, isTestProfile, isTestUser } from "../features/test-mode/profiles.ts";

test("test mode requires a configured development user and matching JetOrg superadmin", () => {
  assert.ok(isTestUser("development", "authorized", "authorized"));
  assert.equal(isTestUser("production", "authorized", "authorized"), false);
  assert.equal(isTestUser("development", undefined, "authorized"), false);
  assert.equal(isTestUser("development", "authorized", "other"), false);

  const admin = { id: "authorized", type: "jetorg", level: "superadmin" };
  assert.ok(isTestAdmin(admin, "authorized"));
  for (const actor of [null, { ...admin, id: "other" }, { ...admin, type: "account" }, { ...admin, level: "admin" }]) {
    assert.equal(isTestAdmin(actor, "authorized"), false);
  }
});

test("test mode accepts only loopback hosts and matching forwarded hosts and origins", () => {
  for (const host of ["localhost", "localhost:3000", "127.0.0.1:3000", "[::1]:3000"]) {
    assert.ok(isLocalRequest(new Headers({ host, origin: `http://${host}`, "x-forwarded-host": host })));
  }
  const host = "localhost:3000";
  for (const headers of [
    {}, { host: "localhost.example.org" }, { host: "example.org" }, { host: "localhost:3000@example.org" },
    { host, "x-forwarded-host": "example.org" }, { host, origin: "https://example.org" },
    { host, origin: "http://localhost:3001" }, { host, origin: "null" },
  ]) assert.equal(isLocalRequest(new Headers(headers)), false);
});

test("only seeded local profiles can be selected", () => {
  for (const key of ["admin", "owner", "pilot", "technician", "inspector", "backup", "jetorg"]) assert.ok(isTestProfile(key));
  for (const key of ["live", "constructor", "__proto__", "service_role", undefined, ["pilot"]]) {
    assert.equal(isTestProfile(key), false);
  }
});
