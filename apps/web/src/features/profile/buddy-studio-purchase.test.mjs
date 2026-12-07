import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { ApiHttpError, createApiClient } from "@poshan/api-client";
import ts from "typescript";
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

async function withWorldHook(run) {
  const moduleUrl = new URL("../../lib/world.ts", import.meta.url).href;
  const stateKey = Symbol.for("poshan.world.purchase.test");
  const listeners = new Set();
  const cleanups = [];
  const owner = { id: "account-a" };
  let auth = { user: owner, accessToken: "fixture-initial" };
  const fixture = {
    reads: [],
    calls: [],
    refresh: async () => {
      fixture.setAuth({ user: owner, accessToken: "fixture-refreshed" });
      return { user: owner, accessToken: auth.accessToken };
    },
    read() {
      fixture.calls.push("GET /world");
      return fixture.reads.shift()();
    },
    setAuth(next) {
      const previous = auth;
      auth = next;
      for (const listener of listeners) listener(auth, previous);
    },
    store: {
      getState: () => auth,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    owner,
    cleanups,
  };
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
            globalThis[Symbol.for("poshan.world.purchase.test")].cleanups.push(effect());
          };
        `) };
        if (specifier === "./api.ts") return { shortCircuit: true, url: stub(`
          const fixture = () => globalThis[Symbol.for("poshan.world.purchase.test")];
          export const api = { getWorld: () => fixture().read() };
          export const useAuthStore = { getState: () => fixture().store.getState(),
            subscribe: (listener) => fixture().store.subscribe(listener) };
          export const refreshSessionOnce = () => {
            fixture().calls.push("refresh session");
            return fixture().refresh();
          };
        `) };
        if (specifier.endsWith("i18n/index.ts")) return { shortCircuit: true, url: stub("export const t = (key) => key;") };
        if (specifier === "./toast.ts") return { shortCircuit: true, url: stub("export const useToastStore = {};") };
      }
      return next(specifier, context);
    },
  });
  try {
    const { useWorld } = await import(moduleUrl);
    await run(useWorld, fixture);
  } finally {
    for (const cleanup of cleanups) cleanup();
    hooks.deregister();
    delete globalThis[stateKey];
  }
}

test("the actual world hook ignores GET results that predate mutation adoption or arrive after cleanup", async () => {
  await withWorldHook(async (useWorld, fixture) => {
    const first = Promise.withResolvers();
    const second = Promise.withResolvers();
    fixture.reads.push(() => first.promise, () => second.promise);
    const world = useWorld();
    world.setWorld(equipped);
    first.resolve(initial);
    await first.promise;
    assert.equal(world.getSnapshot(), equipped);
    const refresh = world.refresh();
    fixture.cleanups.pop()();
    second.resolve(initial);
    await refresh;
    assert.equal(world.getSnapshot(), equipped);
  });
});

const unauthorized = async () => { throw new ApiHttpError("Unauthorized", 401); };
const settled = () => new Promise(setImmediate);

test("world recovers from a 401 with exactly one read retry", async () => {
  await withWorldHook(async (useWorld, fixture) => {
    fixture.reads.push(unauthorized, async () => equipped);
    const world = useWorld();
    await settled();
    assert.equal(world.getSnapshot(), equipped);
    assert.deepEqual(fixture.calls, ["GET /world", "refresh session", "GET /world"]);
  });
});

test("failed refresh and a second 401 end world recovery without another retry", async () => {
  await withWorldHook(async (useWorld, fixture) => {
    fixture.reads.push(unauthorized, unauthorized, unauthorized);
    const refresh = fixture.refresh;
    fixture.refresh = async () => { throw new Error("Refresh rejected"); };
    const world = useWorld();
    await settled();
    assert.equal(world.getSnapshot(), null);
    assert.deepEqual(fixture.calls, ["GET /world", "refresh session"]);

    fixture.refresh = refresh;
    fixture.calls.length = 0;
    await world.refresh();
    assert.equal(world.getSnapshot(), null);
    assert.deepEqual(fixture.calls, ["GET /world", "refresh session", "GET /world"]);
  });
});

test("concurrent world 401s can share one refresh and retry with the updated token", async () => {
  await withWorldHook(async (useWorld, fixture) => {
    const gate = Promise.withResolvers();
    const refresh = fixture.refresh;
    let shared;
    let starts = 0;
    fixture.refresh = () => shared ??= gate.promise.then(() => {
      starts += 1;
      return refresh();
    });
    fixture.reads.push(unauthorized, unauthorized, async () => equipped, async () => equipped);
    const first = useWorld();
    const second = useWorld();
    await settled();
    assert.deepEqual(fixture.calls, ["GET /world", "GET /world", "refresh session", "refresh session"]);
    gate.resolve();
    await settled();
    assert.equal(starts, 1);
    assert.equal(first.getSnapshot(), equipped);
    assert.equal(second.getSnapshot(), equipped);
    assert.deepEqual(fixture.calls.slice(4), ["GET /world", "GET /world"]);
  });
});

test("sign-out and account changes discard an in-flight world recovery", async () => {
  await withWorldHook(async (useWorld, fixture) => {
    for (const session of [
      { user: null, accessToken: null },
      { user: { id: "account-b" }, accessToken: "fixture-other" },
    ]) {
      fixture.setAuth({ user: fixture.owner, accessToken: "fixture-initial" });
      fixture.calls.length = 0;
      const gate = Promise.withResolvers();
      fixture.refresh = () => gate.promise;
      fixture.reads.push(unauthorized);
      const world = useWorld();
      await settled();
      fixture.setAuth(session);
      gate.resolve({ user: fixture.owner });
      await settled();
      assert.equal(world.getSnapshot(), null);
      assert.deepEqual(fixture.calls, ["GET /world", "refresh session"]);
      fixture.cleanups.pop()();
    }
  });
});

test("HTTP 401 on purchase or equipment does not trigger refresh or replay", async (context) => {
  const calls = [];
  context.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([new URL(url).pathname, options.method]);
    return Response.json({ message: "Unauthorized" }, { status: 401 });
  });
  const client = createApiClient({ baseUrl: "http://fixture.invalid" });
  const rejected = (err) => err instanceof ApiHttpError && err.status === 401 &&
    err.message === "Unauthorized";
  await assert.rejects(client.buyWorldItem(item.id), rejected);
  await assert.rejects(client.equipWorldItem(item.id, true), rejected);
  assert.deepEqual(calls, [["/world/shop/buy", "POST"], ["/world/shop/equip", "PATCH"]]);
});

test("a late API refresh cannot install a token after sign-out or account switch", async (context) => {
  let pending;
  context.mock.method(globalThis, "fetch", () => pending.promise);
  for (const nextToken of [null, "fixture-other-account"]) {
    pending = Promise.withResolvers();
    let token = "fixture-initial";
    const installs = [];
    const client = createApiClient({
      baseUrl: "http://fixture.invalid",
      getAccessToken: () => token,
      setAccessToken: (value) => installs.push(value),
    });
    const refresh = client.refresh();
    token = nextToken;
    pending.resolve(Response.json({
      accessToken: "fixture-late",
      user: {
        id: item.id,
        email: "fixture@example.invalid",
        displayName: "Fixture",
        phoneE164: null,
        authProvider: "EMAIL",
        gentleMode: false,
      },
    }));
    await assert.rejects(refresh, /Session changed during refresh/);
    assert.deepEqual(installs, []);
  }
});

const account = {
  id: item.id,
  email: "fixture@example.invalid",
  displayName: "Fixture",
  phoneE164: null,
  authProvider: "EMAIL",
  gentleMode: false,
};
const otherAccount = { ...account, id: hidden.id };

function loadAuthFixture() {
  const file = new URL("../../lib/api.ts", import.meta.url);
  const source = readFileSync(file, "utf8").replace(
    "import.meta.env.VITE_API_URL",
    '"http://fixture.invalid"',
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const module = { exports: {} };
  const require = createRequire(file);
  runInNewContext(outputText, {
    module,
    exports: module.exports,
    require: (name) => name === "../i18n/index.ts" ? { setLanguage() {} } : require(name),
  });
  return module.exports;
}

test("startup restoration and same-account rotation share one refresh per session", async (context) => {
  const { refreshSessionOnce, useAuthStore } = loadAuthFixture();
  let calls = 0;
  context.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return Response.json({ user: account, accessToken: calls === 1 ? "fixture-restored" : "fixture-rotated" });
  });
  const restore = refreshSessionOnce();
  assert.equal(refreshSessionOnce(), restore);
  const restored = await restore;
  assert.equal(restored.user.id, account.id);
  assert.ok(useAuthStore.getState().accessToken === restored.accessToken);
  useAuthStore.getState().setSession(restored.user, restored.accessToken);
  const rotate = refreshSessionOnce();
  assert.equal(refreshSessionOnce(), rotate);
  assert.equal((await rotate).user.id, account.id);
  assert.ok(useAuthStore.getState().accessToken === "fixture-rotated");
  assert.equal(calls, 2);
});

test("a mismatched refresh never reaches auth subscribers or subsequent world requests", async (context) => {
  const { api, refreshSessionOnce, useAuthStore } = loadAuthFixture();
  useAuthStore.getState().setSession(account, "fixture-active");
  const before = useAuthStore.getState();
  const notifications = context.mock.fn();
  const unsubscribe = useAuthStore.subscribe(notifications);
  let worldRequests = 0;
  context.mock.method(globalThis, "fetch", async (url, options) => {
    if (new URL(url).pathname === "/auth/refresh") {
      return Response.json({ user: otherAccount, accessToken: "fixture-mismatched" });
    }
    worldRequests += 1;
    assert.ok(options.headers.Authorization === "Bearer fixture-active");
    return Response.json({ message: "Unauthorized" }, { status: 401 });
  });
  try {
    await assert.rejects(refreshSessionOnce(), /does not match the active session/);
    assert.ok(useAuthStore.getState() === before);
    assert.equal(notifications.mock.callCount(), 0);
    assert.equal(worldRequests, 0);
    await assert.rejects(api.getWorld(), (err) => err instanceof ApiHttpError && err.status === 401);
    assert.equal(worldRequests, 1);
  } finally {
    unsubscribe();
  }
});

test("same-account relogin supersedes an older refresh even if the bearer value repeats", async (context) => {
  const { refreshSessionOnce, useAuthStore } = loadAuthFixture();
  useAuthStore.getState().setSession(account, "fixture-repeat");
  const oldResponse = Promise.withResolvers();
  const newResponse = Promise.withResolvers();
  const responses = [oldResponse, newResponse];
  context.mock.method(globalThis, "fetch", () => responses.shift().promise);
  const old = refreshSessionOnce();
  useAuthStore.getState().clearSession();
  useAuthStore.getState().setSession(account, "fixture-repeat");
  const active = refreshSessionOnce();
  assert.notEqual(old, active);

  const before = useAuthStore.getState();
  oldResponse.resolve(Response.json({ user: account, accessToken: "fixture-old" }));
  await assert.rejects(old, /Session changed during refresh/);
  assert.ok(useAuthStore.getState() === before);
  assert.equal(refreshSessionOnce(), active);

  newResponse.resolve(Response.json({ user: account, accessToken: "fixture-new" }));
  await active;
  assert.ok(useAuthStore.getState().accessToken === "fixture-new");
});
