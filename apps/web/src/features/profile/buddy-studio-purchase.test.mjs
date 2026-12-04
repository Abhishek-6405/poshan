import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { createOutfitPurchase, outfitQuote } from "./buddy-studio-purchase.ts";

const item = Object.freeze({ id: "de639650-fd60-42f5-ae7e-35eec59265de", price: 127,
  slot: "outfit", code: "green-kurta", owned: false, equipped: false });
const hidden = Object.freeze({ id: "a533e6e6-44f9-4e30-aae1-b5b772f39e23", slot: "hat",
  code: "buddy-cap", owned: true, equipped: true });
const room = Object.freeze({ id: "80df1683-05ad-4487-9e2c-085f1b25cb53", slot: "floor",
  code: "oak", owned: true, equipped: true });
const initial = Object.freeze({ balance: 155, shop: Object.freeze([item, hidden, room]) });
const purchased = { balance: 28, shop: [{ ...item, owned: true }, hidden, room] };
const equipped = { ...purchased, shop: [{ ...purchased.shop[0], equipped: true }, hidden, room] };
const quote = { itemId: item.id, price: item.price };

function setup({ snapshot = initial, buy = async () => purchased, equip = async () => equipped, read = async () => initial } = {}) {
  let world = snapshot;
  const calls = [];
  const status = [];
  const purchase = createOutfitPurchase({
    snapshot: () => world, adopt: (next) => { world = next; },
    buy: (id) => { calls.push(id); return buy(id); },
    equip: (id, enabled) => { calls.push([id, enabled]); return equip(id, enabled); },
    read: () => { calls.push("GET"); return read(); },
    status: (value) => status.push(value),
  });
  return { purchase, calls, status, world: () => world };
}

test("selecting, estimating and abandoning a quote do not submit a purchase", () => {
  const state = setup();
  assert.deepEqual(outfitQuote(state.world(), item.id), { item, balance: 155, remaining: 28 });
  assert.deepEqual(state.calls, []);
  assert.equal(state.world(), initial);
});

test("confirmed purchase uses the UUID and adopts the full server snapshot without equipping", async () => {
  const state = setup();
  assert.equal(await state.purchase.submit(quote), "owned");
  assert.deepEqual(state.calls, [item.id]);
  assert.equal(state.world(), purchased);
  assert.equal(state.world().balance, 28);
  assert.equal(state.world().shop[0].equipped, false);
  assert.equal(state.world().shop[1], hidden);
  assert.equal(state.world().shop[2], room);
  assert.equal(initial.shop[0].owned, false);
});

test("submission checks current ownership, balance, price and supported catalogue", async () => {
  for (const [snapshot, input, result] of [
    [purchased, quote, "owned"],
    [{ ...initial, balance: 125 }, quote, "insufficient"],
    [null, quote, "unavailable"],
    [{ ...initial, balance: null }, quote, "unavailable"],
    [initial, { ...quote, price: 100 }, "changed"],
    [initial, { ...quote, itemId: hidden.id }, "unavailable"],
  ]) {
    const state = setup({ snapshot });
    assert.equal(await state.purchase.submit(input), result);
    assert.deepEqual(state.calls, []);
  }
});

test("same-tick confirmation submissions are blocked and a detached Studio still gets authoritative state", async () => {
  const response = Promise.withResolvers();
  const state = setup({ buy: () => response.promise });
  const pending = state.purchase.submit(quote);
  assert.equal(await state.purchase.submit(quote), undefined);
  assert.equal(state.world(), initial);
  response.resolve(purchased);
  await pending;
  assert.deepEqual(state.calls, [item.id]);
  assert.deepEqual(state.status, ["pending", "idle"]);
  assert.equal(state.world(), purchased);
});

test("a lost response reconciles ownership without another mutation", async () => {
  const state = setup({ buy: async () => { throw new TypeError("network"); }, read: async () => purchased });
  assert.equal(await state.purchase.submit(quote), "owned");
  assert.equal(state.world(), purchased);
  assert.deepEqual(state.calls, [item.id, "GET"]);
});

test("reconciliation adopts current balance and avoids inventing ownership", async () => {
  const snapshot = { ...initial, balance: 115 };
  const state = setup({ buy: async () => { throw new Error("rejected"); }, read: async () => snapshot });
  assert.equal(await state.purchase.submit(quote), "insufficient");
  assert.equal(state.world(), snapshot);
  assert.equal(state.world().shop[0].owned, false);
});

test("a failed reconciliation locks purchase until a successful explicit refresh", async () => {
  let online = false;
  const state = setup({
    buy: async () => { throw new TypeError("network"); },
    read: async () => { if (!online) throw new TypeError("network"); return purchased; },
  });
  assert.equal(await state.purchase.submit(quote), "uncertain");
  assert.equal(await state.purchase.submit(quote), undefined);
  assert.equal(await state.purchase.refresh(), "uncertain");
  assert.equal(state.world(), initial);
  online = true;
  assert.equal(await state.purchase.refresh(), "owned");
  assert.equal(state.world(), purchased);
  assert.deepEqual(state.calls, [item.id, "GET", "GET", "GET"]);
});

test("equipment rejects unowned and hidden items and adopts the server result for both directions", async () => {
  const state = setup({ snapshot: purchased, equip: async (_, enabled) => enabled ? equipped : purchased });
  assert.equal(await state.purchase.equip(hidden.id, false), "unavailable");
  assert.equal(await setup().purchase.equip(item.id, true), "unavailable");
  assert.equal(await state.purchase.equip(item.id, true), "equipped");
  assert.equal(state.world(), equipped);
  assert.equal(state.world().balance, purchased.balance);
  assert.equal(await state.purchase.equip(item.id, false), "unequipped");
  assert.equal(state.world(), purchased);
  assert.equal(state.world().shop[0].owned, true);
  assert.deepEqual(state.calls, [[item.id, true], [item.id, false]]);
  assert.equal(state.world().shop[1], hidden);
  assert.equal(state.world().shop[2], room);
});

test("switching outfits adopts the server replacement and blocks overlapping equipment and purchases", async () => {
  const blue = { ...item, id: "5ea96cde-cc8c-4958-a183-d919ce707d97", code: "cricket-jersey", owned: true };
  const amber = { ...item, id: "5ea96cde-cc8c-4958-a183-d919ce707d98", code: "saffron-kurta" };
  const before = { balance: 400, shop: [...equipped.shop, blue, amber] };
  const after = { balance: before.balance, shop: [...purchased.shop, { ...blue, equipped: true }, amber] };
  const response = Promise.withResolvers();
  const state = setup({ snapshot: before, equip: () => response.promise });
  const pending = state.purchase.equip(blue.id, true);
  assert.equal(await state.purchase.equip(blue.id, true), undefined);
  assert.equal(await state.purchase.submit({ itemId: amber.id, price: amber.price }), undefined);
  assert.equal(state.world(), before);
  response.resolve(after);
  assert.equal(await pending, "equipped");
  assert.deepEqual(state.calls, [[blue.id, true]]);
  assert.equal(state.world(), after);
  assert.equal(state.world().shop[0].equipped, false);
});

test("a purchase must finish before an owned outfit can be equipped", async () => {
  const response = Promise.withResolvers();
  const state = setup({ buy: () => response.promise });
  const pending = state.purchase.submit(quote);
  assert.equal(await state.purchase.equip(item.id, true), undefined);
  response.resolve(purchased);
  assert.equal(await pending, "owned");
  assert.equal(await state.purchase.equip(item.id, true), "equipped");
  assert.deepEqual(state.calls, [item.id, [item.id, true]]);
});

test("equipment reconciliation reports the observed state and locks mutations when the read fails", async () => {
  let fresh;
  const state = setup({
    snapshot: purchased,
    equip: async () => { throw new TypeError("lost response"); },
    read: async () => { if (!fresh) throw new TypeError("offline"); return fresh; },
  });
  assert.equal(await state.purchase.equip(item.id, true), "uncertain");
  assert.equal(await state.purchase.submit(quote), undefined);
  assert.equal(await state.purchase.equip(item.id, true), undefined);
  fresh = equipped;
  assert.equal(await state.purchase.refresh(), "equipped");
  assert.equal(state.world(), equipped);
  assert.equal(await state.purchase.equip(item.id, false), "equipment-unconfirmed");
  assert.equal(state.world(), equipped);
  assert.deepEqual(state.calls, [[item.id, true], "GET", "GET", [item.id, false], "GET"]);
});

test("the actual world hook ignores GET results that predate mutation adoption or arrive after cleanup", async () => {
  const moduleUrl = new URL("../../lib/world.ts", import.meta.url).href;
  const stateKey = Symbol.for("poshan.world.purchase.test");
  const first = Promise.withResolvers();
  const second = Promise.withResolvers();
  const reads = [first, second];
  const fixture = { read: () => reads.shift().promise };
  globalThis[stateKey] = fixture;
  const stub = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === moduleUrl) {
        if (specifier === "react") return { shortCircuit: true, url: stub(`
          export const useCallback = (fn) => fn;
          export const useRef = (current) => ({ current });
          export const useState = (value) => [value, () => {}];
          export const useEffect = (effect) => {
            globalThis[Symbol.for("poshan.world.purchase.test")].cleanup = effect();
          };
        `) };
        if (specifier === "./api.ts") return { shortCircuit: true, url: stub(`
          export const api = { getWorld: () => globalThis[Symbol.for("poshan.world.purchase.test")].read() };
        `) };
        if (specifier.endsWith("i18n/index.ts")) return { shortCircuit: true, url: stub("export const t = (key) => key;") };
        if (specifier === "./toast.ts") return { shortCircuit: true, url: stub("export const useToastStore = {};") };
      }
      return next(specifier, context);
    },
  });
  try {
    const { useWorld } = await import(moduleUrl);
    const world = useWorld();
    world.setWorld(equipped);
    first.resolve(initial);
    await first.promise;
    assert.equal(world.getSnapshot(), equipped);
    const refresh = world.refresh();
    fixture.cleanup();
    second.resolve(initial);
    await refresh;
    assert.equal(world.getSnapshot(), equipped);
  } finally {
    hooks.deregister();
    delete globalThis[stateKey];
  }
});
