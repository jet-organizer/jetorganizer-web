import assert from "node:assert/strict";
import test from "node:test";
import { guardDashboardHistory } from "../features/dashboard/navigation.ts";

function historyFixture() {
  const events = [];
  const browser = new EventTarget();
  browser.location = { pathname: "/app", reload: () => events.push("reload") };
  const dispose = guardDashboardHistory(browser, () => events.push("conceal"));
  function visit(path, event = "popstate", persisted = false) {
    browser.location.pathname = path;
    browser.dispatchEvent(Object.assign(new Event(event), { persisted }));
  }
  return { events, visit, dispose };
}

const logbook = "/app/logbooks/aircraft";
const schedule = "/app/scheduling";
const users = "/app/accounts/users";
const protectedRoutes = [logbook, schedule, users];

for (const route of protectedRoutes) {
  test(`history conceals ${route} and navigation before requesting fresh access`, () => {
    for (const path of [route, route + "/"]) {
      const { events, visit } = historyFixture();
      visit("/app/aircraft");
      visit("/app");
      visit(path);
      assert.deepEqual(events, ["conceal", "reload"]);
    }
  });

  test(`a frozen ${route} hides before suspension and reloads only once on restore`, () => {
    const { events, visit } = historyFixture();
    visit(route, "pagehide", true);
    assert.deepEqual(events, ["conceal"]);
    visit(route, "pageshow", true);
    visit(route);
    assert.equal(events.at(-1), "reload");
    assert.equal(events.filter(event => event === "reload").length, 1);
  });
}

test("initial loads, unrelated pages and disposed guards leave navigation alone", () => {
  const { events, visit, dispose } = historyFixture();
  for (const route of protectedRoutes) {
    visit(route, "pageshow");
    visit(route, "pagehide");
  }
  for (const path of [
    "/app", "/app/accounts", "/app/accounts/aircraft-users", "/app/logbooks/maintenance",
    logbook + "/document/test", logbook + "-other", schedule + "/other", schedule + "-other",
    users + "/other", users + "-other",
  ]) {
    visit(path);
    visit(path, "pagehide", true);
    visit(path, "pageshow", true);
  }
  dispose();
  for (const route of protectedRoutes) {
    visit(route);
    visit(route, "pagehide", true);
    visit(route, "pageshow", true);
  }
  assert.deepEqual(events, []);
});
