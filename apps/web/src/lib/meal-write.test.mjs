import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { ApiHttpError } from "@poshan/api-client";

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
const { createMealWrites, copyMealOperations } = await import("./meal-write.ts");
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
