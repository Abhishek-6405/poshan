import assert from "node:assert/strict";
import test from "node:test";
import { BuddyTypeSchema } from "@poshan/shared";
import { buddyFrame, canRenderStaticBuddy, getBuddyModel } from "./buddy-models.ts";
import { responsiveViewHeight } from "./me-hero.ts";

test("only Santra has a model and the two framing presets are finite", () => {
  for (const type of BuddyTypeSchema.options) {
    assert.equal(Boolean(getBuddyModel(type)), type === "SANTRA", type);
  }
  const santra = getBuddyModel("SANTRA");
  assert.equal(santra.url, "/buddies/orange/orange.glb");
  assert.deepEqual(santra.pose, { kind: "sample", clip: "idle", time: 0 });
  for (const frame of Object.values(santra.framing)) {
    assert.ok(Number.isFinite(frame.viewHeight) && frame.viewHeight > 0);
    assert.ok(frame.target.every(Number.isFinite));
  }
  assert.deepEqual(santra.framing.header, { viewHeight: 0.82, target: [0.035, 1.23, 0], minViewWidth: 0.50 });
  assert.deepEqual(santra.framing.collapsed, { viewHeight: 0.99, target: [0.05, 1.23, 0] });
  assert.deepEqual(santra.framing.collapsedWithHat, { viewHeight: 1.29, target: [0.035, 1.31, 0] });
  assert.equal(santra.framing.studio.viewHeight, 1.68);
  assert.equal(getBuddyModel("unknown"), undefined);
  assert.equal(getBuddyModel("constructor"), undefined);
});

test("a new buddy uses the same registry lookup", () => {
  const hypothetical = { ...getBuddyModel("SANTRA"), url: "/buddies/kela/kela.glb", pose: { kind: "baked" } };
  assert.equal(getBuddyModel("KELA", { KELA: hypothetical }), hypothetical);
  assert.equal(getBuddyModel("KELA"), undefined);
});

test("static 3D requires hardware WebGL2", () => {
  assert.equal(canRenderStaticBuddy(true, false), true);
  assert.equal(canRenderStaticBuddy(false, false), false);
  assert.equal(canRenderStaticBuddy(true, true), false);
});

test("presentation selects stable presets without replacing the model entry", () => {
  const santra = getBuddyModel("SANTRA");
  assert.equal(buddyFrame(santra, "expanded", true), santra.framing.header);
  assert.equal(buddyFrame(santra, "collapsed", false), santra.framing.collapsed);
  assert.equal(buddyFrame(santra, "collapsed", true), santra.framing.collapsedWithHat);
  assert.equal(buddyFrame(santra, "studio", false), santra.framing.studio);
  assert.deepEqual(buddyFrame(santra, "studio", false), { viewHeight: 1.68, target: [0, 0.73, 0], minViewWidth: 0.75 });
  assert.deepEqual(buddyFrame(santra, "studio", true), { viewHeight: 1.78, target: [0, 0.80, 0], minViewWidth: 0.75 });
  assert.equal(getBuddyModel("SANTRA"), santra);
});

test("Studio fits the full pose and widens coverage on a narrow stage", () => {
  const frame = buddyFrame(getBuddyModel("SANTRA"), "studio", true);
  assert.ok(frame.target[1] + frame.viewHeight / 2 > 1.61);
  assert.ok(frame.target[1] - frame.viewHeight / 2 < 0);
  assert.equal(responsiveViewHeight(frame, 296, 150), 1.78);
  assert.equal(responsiveViewHeight(frame, 120, 320), 2);
  assert.equal(responsiveViewHeight(frame, 0, 300), 1.78);
  assert.equal(responsiveViewHeight(frame, 296, NaN), 1.78);
});
