import assert from "node:assert/strict";
import test from "node:test";
import { isolateStudioBackground, lockStudioScroll, studioFocusableElements, studioTabTarget } from "./buddy-studio-shell.ts";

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

test("Studio isolates only off-path siblings and restores each original inert attribute", () => {
  const doc = {};
  function node(parentElement = null, inert = null) {
    const item = {
      ownerDocument: doc, parentElement, children: [],
      getAttribute: () => inert,
      setAttribute: (_, value) => { inert = value; },
      removeAttribute: () => { inert = null; },
    };
    parentElement?.children.push(item);
    return item;
  }
  doc.body = node();
  const app = node(doc.body);
  const profile = node(app);
  const nav = node(app, "existing");
  const sticky = node(profile);
  const cards = node(profile);
  const link = node(sticky);
  const modal = node(sticky);
  const close = node(modal);
  for (let cycle = 0; cycle < 2; cycle++) {
    const restore = isolateStudioBackground(modal);
    for (const isolated of [link, cards, nav]) assert.equal(isolated.getAttribute("inert"), "");
    for (const active of [app, profile, sticky, modal, close]) assert.equal(active.getAttribute("inert"), null);
    restore();
    restore();
    assert.equal(nav.getAttribute("inert"), "existing");
    for (const restored of [link, cards]) assert.equal(restored.getAttribute("inert"), null);
  }
});

test("focus helpers filter unavailable controls and wrap against the current list", () => {
  function control({ tabIndex = 0, disabled = false, hidden = false, inert = false, visibility = "visible" } = {}) {
    return {
      tabIndex, visibility,
      matches: () => disabled,
      closest: () => inert,
      getClientRects: () => hidden ? [] : [{}],
    };
  }
  const close = control();
  const panel = control();
  const modal = {
    ownerDocument: { defaultView: { getComputedStyle: (element) => element } },
    querySelectorAll: () => [close, control({ disabled: true }), control({ hidden: true }),
      control({ inert: true }), control({ visibility: "hidden" }), control({ tabIndex: -1 }), panel],
  };
  const items = studioFocusableElements(modal);
  assert.deepEqual(items, [close, panel]);
  assert.equal(studioTabTarget(items, close, true), panel);
  assert.equal(studioTabTarget(items, panel, false), close);
  assert.equal(studioTabTarget(items, close, false), undefined);
  assert.equal(studioTabTarget(items, null, false), close);
  assert.equal(studioTabTarget([close], close, false), close);
  assert.equal(studioTabTarget([], null, true), undefined);
});
