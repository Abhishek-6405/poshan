import assert from "node:assert/strict";
import test from "node:test";
import { BuddyTypeSchema } from "@poshan/shared";
import { canRenderStaticBuddy, getBuddyModel } from "./buddy-models.ts";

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
