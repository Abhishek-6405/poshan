import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import ts from "typescript";
import { categories, defaultCategory, selectStudioItem, studioBuddies, studioItemLabel, studioItems } from "./buddy-studio-catalog.ts";

test("Studio action precedence keeps confirmation, equipment, saving and recovery mutually exclusive", async () => {
  const component = new URL("./BuddyStudioCatalog.tsx", import.meta.url).href;
  // Node loads the action policy from its TSX owner. Visual dependencies are unused in this test.
  const mocks = {
    "../../components/BuddyAvatar.tsx": "export const BuddyAvatar = () => null;",
    "../world/WorldArt.tsx": "export const ItemArt = () => null;",
    "../../i18n/index.ts": "export const t = (key) => key;",
  };
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === component && Object.hasOwn(mocks, specifier)) {
        return { shortCircuit: true, url: `data:text/javascript,${encodeURIComponent(mocks[specifier])}` };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url !== component) return next(url, context);
      const source = readFileSync(new URL(url), "utf8");
      return { shortCircuit: true, format: "module", source: ts.transpileModule(source, {
        fileName: "BuddyStudioCatalog.tsx",
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.ReactJSX },
      }).outputText };
    },
  });
  try {
    const { studioPrimaryAction: action } = await import(component);
    const item = { id: "e098d994-a0d4-4aff-8bab-2c767c9b5240", price: 127, owned: false, equipped: false };
    const quote = { item, balance: 155, remaining: 28 };
    const confirmation = { itemId: item.id, price: item.price };
    assert.deepEqual(action("outfit", "idle", { quote }), { kind: "buy", disabled: false });
    assert.equal(action("outfit", "idle", { quote: { ...quote, remaining: -1 } }).kind, "none");
    assert.equal(action("outfit", "idle", { quote, confirmation }).kind, "confirm");
    assert.equal(action("outfit", "idle", { quote, confirmation: null }).kind, "buy");
    assert.equal(action("outfit", "idle", { quote, confirmation: { ...confirmation, price: 120 } }).kind, "buy");
    assert.equal(action("outfit", "idle", { quote, selected: { owned: true, equipped: false } }).kind, "equip");
    assert.equal(action("outfit", "idle", { quote, selected: { owned: true, equipped: true } }).kind, "unequip");
    assert.deepEqual(action("outfit", "pending", { quote, confirmation }), { kind: "buy", disabled: true });
    assert.deepEqual(action("outfit", "pending", { selected: { owned: true, equipped: true } }), { kind: "unequip", disabled: true });
    assert.deepEqual(action("buddy", "pending", { buddyChanged: true }), { kind: "save", disabled: true });
    assert.deepEqual(action("buddy", "idle", { buddyChanged: false }), { kind: "save", disabled: true });
    assert.deepEqual(action("buddy", "idle", { buddyChanged: true }), { kind: "save", disabled: false });
    for (const tab of categories) {
      assert.deepEqual(action(tab, "uncertain", { quote, confirmation, buddyChanged: true }), { kind: "refresh", disabled: false });
    }
  } finally {
    hooks.deregister();
  }
});

test("outfit card titles are colour-first while original catalogue entries stay intact", () => {
  const codes = ["green-kurta", "saffron-kurta", "cricket-jersey", "mango-season"];
  const items = codes.map((code, index) => Object.freeze({
    id: `e098d994-a0d4-4aff-8bab-2c767c9b524${index}`, code, name: `Server name ${index}`, slot: "outfit",
  }));
  const { items: cards } = studioItems({ shop: items }, false);
  assert.deepEqual(cards.map(studioItemLabel), ["Green", "Saffron", "Blue", "Mango"]);
  cards.forEach((card, index) => assert.equal(card, items[index]));
  assert.deepEqual(cards.map(({ code }) => code), codes);
  assert.deepEqual(cards.map(({ id }) => id), items.map(({ id }) => id));
  assert.equal(studioItemLabel({ slot: "hat", code: "buddy-cap", name: "Buddy cap" }), "Buddy cap");
  assert.equal(studioItemLabel({ slot: "accessory", code: "sunglasses", name: "Sunglasses" }), "Sunglasses");
});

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
  assert.deepEqual(categories, ["outfit", "buddy"]);
  assert.equal(defaultCategory, "outfit");
  assert.deepEqual(studioItems(world, false), { status: "ready", items: items.slice(0, 4) });
  assert.equal(world.shop[4], cap);
  assert.deepEqual([cap.id, cap.price, cap.owned, cap.equipped], ["bd1effcb-4760-4580-b668-777dcb7aaaaa", 90, true, true]);
  assert.equal(world.shop.length, 8);
  assert.equal(world.shop[6].equipped, true);
});

test("seasonal availability follows the supplied snapshot and empty states stay distinct", () => {
  const mango = { code: "mango-season", slot: "outfit", owned: true };
  assert.deepEqual(studioItems({ shop: [mango] }, false).items, [mango]);
  assert.deepEqual(studioItems({ shop: [] }, false), { status: "empty", items: [] });
  assert.equal(studioItems(null, false).status, "loading");
  assert.equal(studioItems(null, true).status, "unavailable");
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
