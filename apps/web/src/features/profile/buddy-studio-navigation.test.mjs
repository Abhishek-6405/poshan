import assert from "node:assert/strict";
import test from "node:test";
import { planStudioNavigation } from "./buddy-studio-navigation.ts";

const location = {
  key: "first", pathname: "/profile", search: "?studio=1&source=home&tag=a&tag=b",
  hash: "#me-settings", state: { source: "home" },
};
const ready = { ready: true, openerAvailable: true, alreadyOpen: false, handledKey: null };

test("a valid Profile intent opens Studio and replaces only the consumed query parameter", () => {
  const plan = planStudioNavigation(location, ready);
  assert.deepEqual(plan, {
    open: true,
    to: { pathname: "/profile", search: "?source=home&tag=a&tag=b", hash: "#me-settings" },
    options: { replace: true, state: location.state, preventScrollReset: true },
  });
  assert.equal(plan.options.state, location.state);
});

test("ordinary Profile and invalid or ambiguous Studio values have no intent", () => {
  for (const search of ["", "?source=home", "?studio", "?studio=0", "?studio=true", "?studio=1&studio=0"]) {
    assert.equal(planStudioNavigation({ ...location, search }, ready), undefined);
  }
});

test("readiness and opener checks leave the URL eligible for recovery only on Profile", () => {
  assert.equal(planStudioNavigation(location, { ...ready, ready: false }), undefined);
  assert.equal(planStudioNavigation(location, { ...ready, openerAvailable: false }), undefined);
  assert.equal(planStudioNavigation({ ...location, pathname: "/buddy" }, ready), undefined);
  assert.equal(planStudioNavigation(location, ready).open, true);
});

test("one consumed location cannot open again, but deliberate navigation can", () => {
  const first = planStudioNavigation(location, ready);
  const handled = { ...ready, handledKey: location.key };
  assert.equal(planStudioNavigation(location, handled), undefined);
  assert.equal(planStudioNavigation({ ...location, ...first.to, key: "replacement" }, handled), undefined);
  assert.equal(planStudioNavigation({ ...location, key: "deliberate" }, handled).open, true);
});

test("an existing Studio accepts the intent without another open request", () => {
  const plan = planStudioNavigation(location, { ...ready, alreadyOpen: true, openerAvailable: false });
  assert.equal(plan.open, false);
  assert.equal(plan.options.replace, true);
});
