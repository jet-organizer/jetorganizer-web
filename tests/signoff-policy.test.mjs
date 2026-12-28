import assert from "node:assert/strict";
import test from "node:test";
import { includesPermission, policyChanges } from "../features/settings/models/signoff-policy.ts";

const watch = { type: "A&P", operation: "watch" };
const resolve = { type: "A&P", operation: "resolve_watch" };
const avionics = { type: "Avionics", operation: "watch" };

test("Signoff settings match both the license and the action", () => {
  assert.equal(includesPermission([watch], { ...watch }), true);
  assert.equal(includesPermission([watch], resolve), false);
  assert.equal(includesPermission([watch], avionics), false);
  assert.equal(includesPermission([], watch), false);
});

test("Reordering or undoing selections does not prompt for a save", () => {
  assert.deepEqual(policyChanges([watch, resolve], [resolve, { ...watch }]), []);
});

test("The confirmation and history list exactly the added and removed permissions", () => {
  assert.deepEqual(policyChanges([watch, resolve], [avionics, resolve]), [
    { ...avionics, enabled: true }, { ...watch, enabled: false },
  ]);
  assert.deepEqual(policyChanges([watch], []), [{ ...watch, enabled: false }]);
});
