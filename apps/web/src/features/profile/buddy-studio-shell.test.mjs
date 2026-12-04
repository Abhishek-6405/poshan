import assert from "node:assert/strict";
import test from "node:test";
import { lockStudioScroll } from "./buddy-studio-shell.ts";

function style() {
  const entries = new Map();
  return {
    getPropertyValue: (key) => entries.get(key)?.[0] ?? "",
    getPropertyPriority: (key) => entries.get(key)?.[1] ?? "",
    setProperty: (key, value, priority) => entries.set(key, [value, priority]),
    removeProperty: (key) => entries.delete(key),
  };
}

test("Studio cleanup restores the previous styles and original scroll after repeated opens", () => {
  const root = { clientWidth: 390, style: style() };
  const body = { style: style() };
  root.style.setProperty("overflow-y", "scroll", "important");
  const restored = [];
  const view = {
    document: { documentElement: root, body },
    innerWidth: 390, scrollX: 0, scrollY: 82,
    getComputedStyle: () => ({ scrollbarGutter: "auto" }),
    scrollTo: (position) => restored.push(position),
  };
  for (let cycle = 0; cycle < 2; cycle++) {
    const cleanup = lockStudioScroll(view);
    assert.equal(root.style.getPropertyValue("overflow-y"), "hidden");
    assert.equal(body.style.getPropertyValue("overflow-y"), "hidden");
    view.scrollY = 0;
    cleanup();
    cleanup();
    assert.equal(root.style.getPropertyValue("overflow-y"), "scroll");
    assert.equal(root.style.getPropertyPriority("overflow-y"), "important");
    assert.equal(root.style.getPropertyValue("overscroll-behavior"), "");
    assert.equal(body.style.getPropertyValue("overflow-y"), "");
    view.scrollY = 82;
  }
  const original = { left: 0, top: 82, behavior: "instant" };
  assert.deepEqual(restored, [original, original]);
});
