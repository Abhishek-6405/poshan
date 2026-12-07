import assert from "node:assert/strict";
import test from "node:test";
import { legacyBuddyRedirect } from "./legacy-buddy-navigation.ts";
import { planStudioNavigation } from "./buddy-studio-navigation.ts";

test("legacy room bookmarks replace history and discard obsolete query and fragment values", () => {
  for (const suffix of ["", "?preview3d=1", "?studio=1#room"]) {
    const { hash } = new URL(`https://example.test/buddy${suffix}`);
    assert.deepEqual(legacyBuddyRedirect(hash), { to: "/profile", replace: true });
  }
});

test("legacy shop bookmarks replace history with the existing one-shot Studio intent", () => {
  const { hash } = new URL("https://example.test/buddy?preview3d=1#shop");
  const redirect = legacyBuddyRedirect(hash);
  assert.deepEqual(redirect, { to: "/profile?studio=1", replace: true });
  const { pathname, search, hash: destinationHash } = new URL(redirect.to, "https://example.test");
  const plan = planStudioNavigation({ key: "redirect", pathname, search, hash: destinationHash, state: null },
    { ready: true, openerAvailable: true, alreadyOpen: false, handledKey: null });
  assert.equal(plan.open, true);
  assert.deepEqual(plan.to, { pathname: "/profile", search: "", hash: "" });
  assert.equal(plan.options.replace, true);
});
