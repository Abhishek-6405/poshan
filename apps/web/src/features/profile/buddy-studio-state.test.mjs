import assert from "node:assert/strict";
import test from "node:test";
import { buddyFrame, getBuddyModel } from "./buddy-models.ts";
import { canPreviewOutfit, confirmedStageClothes, effectiveStageAppearance, emptyPreview, syncPreviewSession } from "./buddy-studio-state.ts";

const item = (id, code, slot, color, equipped = false) => Object.freeze({
  id: `4a809a79-a159-42d4-aacd-2b94254f${id}`, code, slot, color, owned: equipped, equipped,
});
const green = item("0001", "green-kurta", "outfit", "#172839");
const saffron = item("0002", "saffron-kurta", "outfit", "#A24518", true);
const cap = item("0003", "buddy-cap", "hat", "#B02241", true);
const glasses = item("0004", "sunglasses", "accessory", "#142330", true);
const dupatta = item("0005", "dupatta", "accessory", "#FF1122");
const mango = item("0006", "mango-season", "outfit", "invalid");
const world = Object.freeze({ balance: 45, shop: Object.freeze([green, saffron, cap, glasses, dupatta, mango]) });
const confirmed = Object.freeze({ outfit: saffron.color });
const model = getBuddyModel("SANTRA");
const resolve = (overrides, appearance = confirmed) => effectiveStageAppearance(true, appearance, world, overrides, model, true);

test("the latest equipped outfit drives Me and Studio after closing, resetting or reloading", () => {
  const equippedWorld = { ...world, shop: [{ ...green, owned: true, equipped: true }, { ...saffron, equipped: false }, cap] };
  const updated = confirmedStageClothes(equippedWorld);
  assert.equal(effectiveStageAppearance(false, updated, equippedWorld, { outfit: saffron.id }, model, true).clothes.outfit, green.color);
  assert.equal(effectiveStageAppearance(true, updated, equippedWorld, emptyPreview, model, true).clothes.outfit, green.color);
  const unequippedWorld = { ...equippedWorld, shop: [{ ...green, owned: true, equipped: false }, cap] };
  assert.equal(confirmedStageClothes(unequippedWorld).outfit, undefined);
  assert.equal(unequippedWorld.shop[0].owned, true);
  assert.equal(confirmedStageClothes(unequippedWorld).hat, cap.color);
});

test("initial and reset preview use the confirmed outfit, including an already equipped selection", () => {
  assert.deepEqual(resolve(emptyPreview), { clothes: confirmed, applied: {} });
  assert.deepEqual(resolve({ outfit: saffron.id }).clothes, confirmed);
  assert.equal(resolve({ outfit: null }).clothes.outfit, undefined);
  assert.equal(resolve(emptyPreview, {}).clothes.outfit, undefined);
});

test("Studio applies an outfit UUID and colour while hiding confirmed accessories", () => {
  const equipped = Object.freeze({ ...confirmed, hat: cap.color, accessory: glasses.color });
  const preview = resolve({ outfit: green.id }, equipped);
  assert.deepEqual(preview, { clothes: { outfit: green.color }, applied: { outfit: green.id } });
  assert.deepEqual(resolve(emptyPreview, equipped).clothes, { outfit: saffron.color });
  assert.equal(effectiveStageAppearance(false, equipped, world, { outfit: green.id }, model, true).clothes, equipped);
  assert.equal(world.balance, 45);
  assert.equal(green.owned, false);
  assert.equal(green.equipped, false);
  assert.equal(saffron.equipped, true);
  for (const item of [cap, glasses]) {
    assert.equal(item.owned, true);
    assert.equal(item.equipped, true);
  }
});

test("hidden items, wrong slots and missing UUIDs leave confirmed appearance intact", () => {
  assert.deepEqual(resolve({ outfit: cap.id }).applied, {});
  assert.deepEqual(resolve({ outfit: dupatta.id }).applied, {});
  assert.deepEqual(resolve({ outfit: "missing" }).applied, {});
  assert.deepEqual(resolve({ outfit: mango.id }).clothes, { outfit: "#F6A93B" });
});

test("illustrated and not-yet-ready stages apply no overrides", () => {
  assert.equal(canPreviewOutfit(getBuddyModel("MANGO"), true), false);
  assert.equal(canPreviewOutfit(model, false), false);
  assert.deepEqual(effectiveStageAppearance(true, confirmed, world, { outfit: green.id }, model, false),
    { clothes: confirmed, applied: {} });
});

test("a confirmed cap does not affect Studio framing and still affects collapsed Me framing", () => {
  const equipped = { ...confirmed, hat: cap.color };
  const studio = resolve(emptyPreview, equipped).clothes;
  const me = effectiveStageAppearance(false, equipped, world, emptyPreview, model, true).clothes;
  assert.equal(buddyFrame(model, "studio", studio.hat !== undefined), model.framing.studio);
  assert.equal(buddyFrame(model, "collapsed", me.hat !== undefined), model.framing.collapsedWithHat);
  assert.equal(getBuddyModel("SANTRA"), model);
});

test("closing, reopening and changing the buddy start clean while ordinary renders retain the session", () => {
  const opener = {};
  const open = { opener, type: "SANTRA", overrides: { outfit: green.id } };
  assert.equal(syncPreviewSession(open, opener, "SANTRA"), open);
  const closed = syncPreviewSession(open, null, "SANTRA");
  const reopened = syncPreviewSession(closed, opener, "SANTRA");
  assert.deepEqual(reopened.overrides, {});
  const latest = { outfit: mango.color };
  assert.deepEqual(resolve(reopened.overrides, latest).clothes, latest);
  assert.deepEqual(syncPreviewSession(open, opener, "MANGO").overrides, {});
});
