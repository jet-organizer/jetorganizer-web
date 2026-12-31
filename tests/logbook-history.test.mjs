import assert from "node:assert/strict";
import test from "node:test";
import { guardLogbookHistory } from "../features/dashboard/navigation.ts";

function historyFixture() {
  const events = [];
  const browser = new EventTarget();
  browser.location = { pathname: "/app", reload: () => events.push("reload") };
  const dispose = guardLogbookHistory(browser, () => events.push("conceal"));
  function visit(path, event = "popstate", persisted = false) {
    browser.location.pathname = path;
    browser.dispatchEvent(Object.assign(new Event(event), { persisted }));
  }
  return { events, visit, dispose };
}

const logbook = "/app/logbooks/aircraft";

test("history traversal conceals flights and navigation before requesting fresh access", () => {
  for (const path of [logbook, logbook + "/"]) {
    const { events, visit } = historyFixture();
    visit("/app/aircraft");
    visit("/app");
    visit(path);
    assert.deepEqual(events, ["conceal", "reload"]);
  }
});

test("a frozen document hides the old view before suspension and reloads only once on restore", () => {
  const { events, visit } = historyFixture();
  visit(logbook, "pagehide", true);
  assert.deepEqual(events, ["conceal"]);
  visit(logbook, "pageshow", true);
  visit(logbook);
  assert.equal(events.at(-1), "reload");
  assert.equal(events.filter(event => event === "reload").length, 1);
});

test("initial loads, unrelated pages and disposed guards leave navigation alone", () => {
  const { events, visit, dispose } = historyFixture();
  visit(logbook, "pageshow");
  visit(logbook, "pagehide");
  for (const path of ["/app", "/app/logbooks/maintenance", logbook + "/document/test", logbook + "-other"]) {
    visit(path);
    visit(path, "pagehide", true);
    visit(path, "pageshow", true);
  }
  dispose();
  visit(logbook);
  visit(logbook, "pagehide", true);
  visit(logbook, "pageshow", true);
  assert.deepEqual(events, []);
});
