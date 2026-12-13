import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { ApiHttpError, createApiClient, MealAcknowledgementError } from "@poshan/api-client";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith("/lib/meal-write.ts")) {
      const stub = specifier === "./api.ts" ? "export const useAuthStore = { subscribe() {} };" :
        specifier === "../i18n/index.ts" ? "export const locale = () => 'en', t = key => key, useLocale = () => {};" : null;
      if (stub) return { url: "data:text/javascript," + encodeURIComponent(stub), shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { createMealWrites, copyMealOperations, mealOperationId } = await import("./meal-write.ts");
hook.deregister();

const timezone = "Asia/Kolkata";
const day = "2026-12-09";
const beforeMidnight = new Date("2026-12-09T18:29:59Z");
const response = { day: { date: day }, rewards: { xpGained: 10 } };
const deferred = () => Promise.withResolvers();

test("pending writes block overlapping handlers synchronously and intentional identical meals have fresh identities", async () => {
  const store = createMealWrites();
  const hold = deferred();
  let calls = 0;
  const send = () => { calls++; return hold.promise; };
  const run = () => store.write({ items: [] }, day, timezone, send, { now: beforeMidnight });
  const pending = run();
  const first = store.get().id;
  await assert.rejects(run(), { kind: "pending" });
  assert.equal(calls, 1);
  hold.resolve(response);
  assert.equal(await pending, response);
  assert.equal(store.receipt().phase, "confirmed");
  await run();
  assert.equal(calls, 2);
  assert.notEqual(store.receipt().id, first);
});

test("dismissed callbacks cannot consume success and reopening cannot send a second write", async () => {
  const store = createMealWrites();
  const hold = deferred();
  let mounted = true;
  const old = store.write({}, day, timezone, () => hold.promise, { current: () => mounted, now: beforeMidnight });
  mounted = false;
  await assert.rejects(store.write({}, day, timezone, () => assert.fail("Reopened sent"), { now: beforeMidnight }), { kind: "pending" });
  hold.resolve(response);
  await assert.rejects(old, { kind: "stale" });
  assert.equal(store.receipt().phase, "confirmed");
  assert.equal(store.get(), null);
});

test("a rejected guard request releases the operation for a new explicit submission", async () => {
  const store = createMealWrites();
  const unauthorized = new ApiHttpError("Unauthorized", 401);
  await assert.rejects(store.write({}, day, timezone, async () => { throw unauthorized; }, { now: beforeMidnight }),
    { status: 401 });
  assert.equal(store.receipt().phase, "rejected");
  assert.equal(store.get(), null);
  await store.write({}, day, timezone, async () => response, { now: beforeMidnight });
  assert.equal(store.receipt().phase, "confirmed");
});

test("ambiguous HTTP errors preserve the frozen midnight payload and require explicit day review", async () => {
  const store = createMealWrites();
  const hold = deferred();
  let requests = 0;
  const input = { items: [{ quantity: 1 }] };
  const pending = store.write(input, day, timezone, (body) => {
    requests++;
    assert.equal(body.loggedAt, beforeMidnight.toISOString());
    assert.ok(Object.isFrozen(body.items[0]));
    return hold.promise;
  }, { now: beforeMidnight });
  input.items[0].quantity = 9;
  const operation = store.get();
  hold.reject(new ApiHttpError("Server could have saved this", 400));
  await assert.rejects(pending, { kind: "ambiguous" });
  const review = store.get();
  assert.equal(review.id, operation.id);
  assert.equal(review.date, day);
  assert.equal(review.startedAt, beforeMidnight.toISOString());
  assert.equal(review.payload.items[0].quantity, 1);
  store.acknowledge(review.id, "2026-12-10");
  await assert.rejects(store.write({}, day, timezone, () => assert.fail("Unexpected replay"), {
    now: new Date("2026-12-09T18:30:01Z"),
  }), { kind: "ambiguous" });
  assert.equal(requests, 1);
  store.acknowledge(review.id, day);
  assert.equal(store.get(), null);
});

test("an old account completion cannot clear or publish data into the current session", async () => {
  const store = createMealWrites();
  const old = deferred();
  const next = deferred();
  const first = store.write({}, day, timezone, () => old.promise, { now: beforeMidnight });
  store.reset();
  const second = store.write({}, day, timezone, () => next.promise, { now: beforeMidnight });
  const active = store.get();
  old.resolve(response);
  await assert.rejects(first, { kind: "stale" });
  assert.equal(store.get(), active);
  assert.equal(store.receipt(), null);
  next.resolve(response);
  await second;
  assert.equal(store.receipt().id, active.id);
});

test("copy reserves one batch, keeps successes, and only resumes unattempted items after ambiguity", async () => {
  const store = createMealWrites();
  const sent = [];
  let lease = store.reserve();
  const write = (item) => store.write({ sourceMealLogId: item }, null, timezone, async (body) => {
    sent.push(body);
    if (item === "uncertain") throw new TypeError("Response lost");
    return response;
  }, { now: beforeMidnight, lease, expectedDay: day, copyTimestamp: beforeMidnight.toISOString() });
  const attempt = copyMealOperations(["saved", "uncertain", "remaining"], write);
  await assert.rejects(store.write({}, day, timezone, () => assert.fail("Overlapping write"), { now: beforeMidnight }),
    { kind: "pending" });
  const result = await attempt;
  store.release(lease);
  assert.deepEqual(result, { succeeded: ["saved"], remaining: ["remaining"], unresolved: "uncertain" });
  store.acknowledge(store.get().id, day);
  lease = store.reserve();
  await copyMealOperations(result.remaining, write);
  store.release(lease);
  assert.deepEqual(sent.map(body => body.sourceMealLogId), ["saved", "uncertain", "remaining"]);
  assert.ok(sent.every(body => body.loggedAt === beforeMidnight.toISOString()));
});

test("leaving a batch preserves in-flight success without sending another request", async () => {
  const saved = deferred();
  const sent = [];
  let mounted = true;
  const completion = copyMealOperations(["first", "second"], async (item) => {
    sent.push(item);
    await saved.promise;
  }, () => mounted);
  mounted = false;
  saved.resolve();
  assert.deepEqual(await completion, { succeeded: ["first"], remaining: ["second"], unresolved: undefined });
  assert.deepEqual(sent, ["first"]);
});

test("copy-to-now stops before a new undated send would change the destination day", async () => {
  const store = createMealWrites();
  const lease = store.reserve();
  await assert.rejects(store.write({}, null, timezone, () => assert.fail("Undated copy crossed midnight"), {
    lease, expectedDay: day, now: beforeMidnight,
  }), { kind: "day-changed" });
  store.release(lease);
  assert.equal(store.get(), null);
});

const v4 = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const acknowledged = status => ({ ...response, meal: { id: "meal" }, idempotencyStatus: status });
function keyedStore() {
  const auth = { account: "first", authenticated: true, revision: 1 };
  return { auth, store: createMealWrites({ enabled: true, auth: () => auth }) };
}

test("the default capability preserves unkeyed log-now payloads and cannot retry them", async () => {
  const store = createMealWrites();
  let calls = 0;
  await assert.rejects(store.write({ items: [] }, null, timezone, async (body, options) => {
    calls++;
    assert.deepEqual(body, { items: [] });
    assert.equal(options, undefined);
    throw new TypeError();
  }, { now: beforeMidnight }), { kind: "ambiguous" });
  assert.equal(await store.retry(store.get().id), undefined);
  assert.equal(calls, 1);
});

test("generates canonical UUIDv4 keys on native and secure fallback paths", () => {
  assert.match(mealOperationId(), v4);
  let calls = 0;
  const fallback = { getRandomValues(bytes) { calls++; return bytes.fill(255); } };
  assert.equal(mealOperationId(fallback), "ffffffff-ffff-4fff-bfff-ffffffffffff");
  assert.equal(calls, 1);
});

test("keyed log-now freezes its timestamp and reuses the exact operation after a lost committed response", async () => {
  const { store } = keyedStore();
  const payload = { items: [{ quantity: 1 }] };
  const sent = [];
  const hold = deferred();
  const send = async (body, options) => {
    sent.push({ body, options });
    if (sent.length === 1) throw new TypeError("Lost after commit");
    return hold.promise;
  };
  await assert.rejects(store.write(payload, null, timezone, send, { now: beforeMidnight }), { kind: "ambiguous" });
  const original = store.get();
  assert.match(original.id, v4);
  assert.equal(original.date, day);
  assert.equal(sent[0].body.loggedAt, beforeMidnight.toISOString());
  payload.items[0].quantity = 2;
  const retry = store.retry(original.id);
  assert.equal(await store.retry(original.id), undefined);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(sent[1].body.items[0].quantity, 1);
  hold.resolve(acknowledged("replayed"));
  assert.equal((await retry).rewards, undefined);
  assert.deepEqual(store.receipt().summary, response.day);
  assert.equal(store.receipt().notice, "recovered");
});

test("created acknowledgements keep legitimate rewards and identical new meals get different keys", async () => {
  const { store } = keyedStore();
  const keys = [];
  const send = async (_body, options) => {
    keys.push(options.idempotencyKey);
    return acknowledged("created");
  };
  for (let i = 0; i < 2; i++) {
    const result = await store.write({}, day, timezone, send, { now: beforeMidnight });
    assert.deepEqual(result.rewards, response.rewards);
  }
  assert.notEqual(keys[0], keys[1]);
});

test("a deleted replay settles the original operation and does not return rewards", async () => {
  const { store } = keyedStore();
  const result = await store.write({}, day, timezone, async () => ({
    ...acknowledged("replayed"), meal: null,
  }), { now: beforeMidnight });
  assert.equal(result.meal, null);
  assert.equal(result.rewards, undefined);
  assert.equal(store.receipt().notice, "deleted");
  assert.equal(store.get(), null);
});

for (const value of [undefined, "unknown"]) {
  test(`acknowledgement ${value} blocks retries and future keyed sends without legacy fallback`, async () => {
    const { store } = keyedStore();
    await assert.rejects(store.write({}, day, timezone, async () => ({
      ...response, idempotencyStatus: value,
    }), { now: beforeMidnight }), { kind: "ambiguous" });
    const original = store.get();
    assert.equal(original.issue, "acknowledgement");
    assert.equal(await store.retry(original.id), undefined);
    store.acknowledge(original.id, day);
    await assert.rejects(store.write({}, day, timezone, () => assert.fail("Unexpected fallback"), {
      now: beforeMidnight,
    }), { kind: "ambiguous" });
  });
}

for (const [code, issue] of [["MEAL_IDEMPOTENCY_CONFLICT", "conflict"], ["MEAL_LOGGING_DATE_CHANGED", "date"]]) {
  test(`${code} requires explicit diary review and does not regenerate a key`, async () => {
    const { store } = keyedStore();
    await assert.rejects(store.write({}, day, timezone, async () => {
      throw new ApiHttpError("Conflict", 409, code);
    }, { now: beforeMidnight }), { kind: "ambiguous" });
    const original = store.get();
    assert.equal(original.issue, issue);
    assert.equal(await store.retry(original.id), undefined);
    assert.equal(store.get().id, original.id);
    store.acknowledge(original.id, day);
    await store.write({}, day, timezone, async (_body, options) => {
      assert.notEqual(options.idempotencyKey, original.id);
      return acknowledged("created");
    }, { now: beforeMidnight });
  });
}

test("retry 401 preserves ambiguity until authentication rotates and prevents another account from replaying", async () => {
  const { store, auth } = keyedStore();
  let calls = 0;
  await assert.rejects(store.write({}, day, timezone, async () => {
    if (++calls === 1) throw new TypeError("Lost response");
    if (calls === 2) throw new ApiHttpError("Unauthorized", 401);
    return acknowledged("replayed");
  }, { now: beforeMidnight }), { kind: "ambiguous" });
  const original = store.get();
  await assert.rejects(store.retry(original.id), { kind: "ambiguous" });
  assert.equal(store.get().issue, "auth");
  assert.equal(await store.retry(original.id), undefined);
  auth.revision += 1;
  auth.account = "other";
  assert.equal(await store.retry(original.id), undefined);
  auth.account = "first";
  assert.equal((await store.retry(original.id)).idempotencyStatus, "replayed");
  assert.equal(calls, 3);
});

test("a pending retry cannot publish a receipt after sign-out or reach a stale screen", async () => {
  const { store } = keyedStore();
  const hold = deferred();
  let calls = 0;
  await assert.rejects(store.write({}, day, timezone, async () => {
    if (++calls === 1) throw new TypeError();
    return hold.promise;
  }, { now: beforeMidnight }), { kind: "ambiguous" });
  const original = store.get();
  assert.equal(await store.retry(original.id, () => false), undefined);
  const pending = store.retry(original.id);
  store.reset();
  hold.resolve(acknowledged("replayed"));
  await assert.rejects(pending, { kind: "stale" });
  assert.equal(store.receipt(), null);
});

test("partial keyed copy retries only its unresolved item then resumes the untouched remainder", async () => {
  const { store } = keyedStore();
  let lease = store.reserve();
  const sent = [];
  const copiedAt = "2026-12-09T06:30:00.000Z";
  const write = (item) => store.write({ sourceMealLogId: item }, null, timezone, async (body, options) => {
    const attempts = sent.filter(entry => entry.body.sourceMealLogId === item).length;
    sent.push({ body, options });
    if (item === "uncertain" && !attempts) throw new TypeError();
    return acknowledged(attempts ? "replayed" : "created");
  }, { lease, kind: "LOG_AGAIN", now: beforeMidnight, expectedDay: day, copyTimestamp: copiedAt });
  const partial = await copyMealOperations(["saved", "uncertain", "unattempted"], write);
  store.release(lease);
  assert.deepEqual(partial, { succeeded: ["saved"], remaining: ["unattempted"], unresolved: "uncertain" });
  assert.equal(store.get().kind, "LOG_AGAIN");
  await store.retry(store.get().id);
  assert.equal(sent.length, 3);
  assert.deepEqual(sent[1], sent[2]);
  lease = store.reserve();
  await copyMealOperations(partial.remaining, write);
  store.release(lease);
  assert.deepEqual(sent.map(({ body }) => body.sourceMealLogId), ["saved", "uncertain", "uncertain", "unattempted"]);
  assert.ok(sent.every(({ body, options }) => body.loggedAt === copiedAt && options.intendedDay === day));
});

test("the real API client forwards headers to both meal endpoints and preserves legacy response shape", async (t) => {
  const validBody = { meal: null, day: {
    date: day, timezone, meals: [], targets: null, remaining: null, incomplete: false,
    totals: { grams: 0, energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  } };
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(validBody, {
    status: 201, headers: { "Idempotency-Status": "replayed" },
  }));
  const client = createApiClient({ baseUrl: "https://poshan.invalid", getAccessToken: () => "test-token" });
  const options = { idempotencyKey: mealOperationId(), intendedDay: day };
  assert.equal((await client.createMeal({}, options)).idempotencyStatus, "replayed");
  assert.equal((await client.logMealAgain({}, options)).idempotencyStatus, "replayed");
  assert.deepEqual(await client.createMeal({}), validBody);
  assert.deepEqual(fetch.mock.calls.map(call => new URL(call.arguments[0]).pathname), ["/meals", "/meals/log-again", "/meals"]);
  for (const call of fetch.mock.calls.slice(0, 2)) {
    assert.equal(call.arguments[1].headers["Idempotency-Key"], options.idempotencyKey);
    assert.equal(call.arguments[1].headers["Idempotency-Local-Date"], day);
    assert.equal(call.arguments[1].headers.Authorization, "Bearer test-token");
  }
  assert.equal(fetch.mock.calls[2].arguments[1].headers["Idempotency-Key"], undefined);
  fetch.mock.mockImplementationOnce(async () => Response.json(validBody, { status: 201 }));
  await assert.rejects(client.createMeal({}, options), MealAcknowledgementError);
  fetch.mock.mockImplementationOnce(async () => Response.json({ code: "MEAL_LOGGING_DATE_CHANGED", message: "Date changed" }, { status: 409 }));
  await assert.rejects(client.logMealAgain({}, options), { status: 409, code: "MEAL_LOGGING_DATE_CHANGED" });
});
