import assert from "node:assert/strict";
import test from "node:test";
import { categories, selectStudioItem, studioBuddies, studioItems } from "./buddy-studio-catalog.ts";

test("Studio exposes only the supported character catalogue and preserves server fields", () => {
  const cap = { id: "bd1effcb-4760-4580-b668-777dcb7aaaaa", code: "buddy-cap", slot: "hat", price: 90, owned: true, equipped: true };
  const items = [
    ...["green-kurta", "saffron-kurta", "cricket-jersey", "mango-season"].map((code) => ({ code, slot: "outfit", price: 129 })),
    cap,
    { code: "sunglasses", slot: "accessory" },
    { code: "dupatta", slot: "accessory", owned: true, equipped: true },
    { code: "green-kurta", slot: "wall", owned: true },
  ];
  const world = { shop: items };
  assert.deepEqual(categories, ["outfit", "hat", "accessory", "buddy"]);
  assert.deepEqual(studioItems(world, false, "outfit"), { status: "ready", items: items.slice(0, 4) });
  const [hat] = studioItems(world, false, "hat").items;
  assert.equal(hat, cap);
  assert.deepEqual([hat.id, hat.price, hat.owned, hat.equipped], [cap.id, 90, true, true]);
  assert.deepEqual(studioItems(world, false, "accessory").items, [items[5]]);
  assert.equal(world.shop.length, 8);
  assert.equal(world.shop[6].equipped, true);
});

test("seasonal availability follows the supplied snapshot and empty states stay distinct", () => {
  const mango = { code: "mango-season", slot: "outfit", owned: true };
  assert.deepEqual(studioItems({ shop: [mango] }, false, "outfit").items, [mango]);
  assert.deepEqual(studioItems({ shop: [] }, false, "outfit"), { status: "empty", items: [] });
  assert.equal(studioItems(null, false, "outfit").status, "loading");
  assert.equal(studioItems(null, true, "outfit").status, "unavailable");
});

test("Buddy lists all eight types and marks only the confirmed buddy", () => {
  const buddies = studioBuddies("SANTRA");
  assert.deepEqual(buddies.map(({ type }) => type), ["MANGO", "KELA", "CHIKOO", "AMROOD", "JAMUN", "NARIYAL", "SANTRA", "ANAAR"]);
  assert.deepEqual(buddies.filter(({ current }) => current).map(({ type }) => type), ["SANTRA"]);
});

test("local selections replace only their category and leave previous state intact", () => {
  const previous = Object.freeze({ outfit: "green", buddy: "SANTRA" });
  const next = selectStudioItem(previous, "outfit", "saffron");
  assert.deepEqual(next, { outfit: "saffron", buddy: "SANTRA" });
  assert.equal(previous.outfit, "green");
});
