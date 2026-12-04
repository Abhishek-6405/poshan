import assert from "node:assert/strict";
import test from "node:test";
import { isolateStudioBackground, lockStudioScroll, openStudioModal, studioFocusableElements, studioTabTarget } from "./buddy-studio-shell.ts";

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

function transitionFixture() {
  const root = { clientWidth: 390, style: style() };
  const doc = { documentElement: root };
  const focus = [];
  const restored = [];
  const timeouts = new Map();
  const motion = Object.assign(new EventTarget(), { matches: false });
  let completed = 0;
  let timerId = 0;
  function node(name, parentElement = null) {
    const attributes = new Map();
    const item = Object.assign(new EventTarget(), {
      ownerDocument: doc, parentElement, children: [], inert: false, isConnected: true, dataset: {}, style: style(),
      getAttribute: (key) => attributes.get(key) ?? null,
      setAttribute: (key, value) => attributes.set(key, value),
      removeAttribute: (key) => attributes.delete(key),
      focus: (options) => focus.push({ name, options }),
    });
    parentElement?.children.push(item);
    return item;
  }
  doc.body = node("body");
  const opener = node("opener", doc.body);
  const modal = node("dialog", doc.body);
  const bar = node("bar", modal);
  const panel = node("panel", modal);
  const close = node("close", bar);
  modal.querySelectorAll = () => [bar, panel];
  modal.querySelector = () => panel;
  const view = {
    document: doc, innerWidth: 390, scrollX: 0, scrollY: 82,
    getComputedStyle: () => ({ scrollbarGutter: "auto", opacity: ".65", transform: "matrix(1, 0, 0, 1, 0, 3)" }),
    matchMedia: () => motion,
    scrollTo: (position) => restored.push(position),
    setTimeout(callback, delay) {
      timeouts.set(++timerId, { callback, delay });
      return timerId;
    },
    clearTimeout: (id) => timeouts.delete(id),
  };
  function open() {
    const session = openStudioModal(view, modal, opener, close);
    return { ...session, close() { session.requestClose(() => { completed++; session.dispose(); }); } };
  }
  function animate(event = "animationend", name = "buddy-studio-controls-out", target = panel) {
    target.dispatchEvent(Object.assign(new Event(event), { animationName: name }));
  }
  return { open, animate, root, modal, bar, panel, opener, focus, restored, motion, timeouts, completed: () => completed };
}

test("opens immediately and keeps the background isolated until one matching exit completes", () => {
  const fixture = transitionFixture();
  const session = fixture.open();
  assert.deepEqual(fixture.focus.map(({ name }) => name), ["close"]);
  assert.equal(fixture.root.style.getPropertyValue("overflow-y"), "hidden");
  assert.equal(fixture.opener.getAttribute("inert"), "");
  assert.equal(fixture.panel.inert, false);
  assert.equal(fixture.timeouts.size, 0);
  session.close();
  session.close();
  assert.equal(fixture.modal.dataset.studioClosing, "true");
  assert.equal(fixture.panel.inert, true);
  assert.equal(fixture.bar.inert, true);
  assert.equal(fixture.panel.style.getPropertyValue("--studio-exit-opacity"), ".65");
  assert.deepEqual(fixture.focus.map(({ name }) => name), ["close", "dialog"]);
  assert.equal(fixture.timeouts.size, 1);
  const [{ delay, callback }] = fixture.timeouts.values();
  assert.ok(delay >= 200 && delay <= 300);
  fixture.animate("animationcancel", "buddy-studio-controls-in");
  fixture.animate("animationend", "buddy-studio-controls-out", fixture.bar);
  assert.equal(fixture.completed(), 0);
  assert.equal(fixture.opener.getAttribute("inert"), "");
  assert.equal(fixture.restored.length, 0);
  fixture.animate();
  callback();
  session.dispose();
  assert.equal(fixture.completed(), 1);
  assert.deepEqual(fixture.focus.map(({ name }) => name), ["close", "dialog", "opener"]);
  assert.deepEqual(fixture.restored, [{ left: 0, top: 82, behavior: "instant" }]);
  assert.equal(fixture.opener.getAttribute("inert"), null);
  assert.equal(fixture.panel.inert, false);
  assert.equal(fixture.timeouts.size, 0);
});

test("reduced motion closes immediately, including when enabled mid-exit", () => {
  for (const alreadyReduced of [true, false]) {
    const fixture = transitionFixture();
    fixture.motion.matches = alreadyReduced;
    const session = fixture.open();
    session.close();
    if (!alreadyReduced) {
      assert.equal(fixture.completed(), 0);
      fixture.motion.matches = true;
      fixture.motion.dispatchEvent(new Event("change"));
    }
    assert.equal(fixture.completed(), 1);
    assert.equal(fixture.timeouts.size, 0);
    assert.equal(fixture.restored.length, 1);
  }
});

test("a cancelled exit or a missing event completes through the same cleanup", () => {
  for (const completion of ["cancel", "timer"]) {
    const fixture = transitionFixture();
    fixture.open().close();
    if (completion === "cancel") fixture.animate("animationcancel");
    else fixture.timeouts.values().next().value.callback();
    assert.equal(fixture.completed(), 1);
    assert.equal(fixture.restored.length, 1);
    assert.equal(fixture.modal.dataset.studioClosing, undefined);
  }
});

test("unmount during exit restores once and suppresses stale completion after reopening", () => {
  const fixture = transitionFixture();
  const first = fixture.open();
  first.close();
  const stale = fixture.timeouts.values().next().value.callback;
  first.dispose();
  first.dispose();
  assert.equal(fixture.restored.length, 1);
  assert.equal(fixture.timeouts.size, 0);
  const second = fixture.open();
  stale();
  fixture.animate();
  assert.equal(fixture.completed(), 0);
  assert.equal(fixture.opener.getAttribute("inert"), "");
  second.dispose();
  assert.equal(fixture.restored.length, 2);
  assert.equal(fixture.focus.filter(({ name }) => name === "opener").length, 2);
});
