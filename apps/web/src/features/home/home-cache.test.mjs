import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./home-cache.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { SwrCache } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

test("serves nothing before the first fetch, then caches and replaces", async () => {
  const cache = new SwrCache(10_000);
  assert.equal(cache.get("k"), null);
  let value = "first";
  const fetcher = async () => value;
  assert.equal(await cache.revalidate("k", 1000, fetcher, true), "first");
  assert.equal(cache.get("k"), "first");
  value = "second";
  // A forced revalidation (mount) always refetches and replaces.
  assert.equal(await cache.revalidate("k", 2000, fetcher, true), "second");
  assert.equal(cache.get("k"), "second");
});

test("unforced revalidation is throttled to once per interval", async () => {
  const cache = new SwrCache(10_000);
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return `v${calls}`;
  };
  await cache.revalidate("k", 1000, fetcher, true);
  assert.equal(calls, 1);
  // Within 10 s: returns the cache without fetching.
  assert.equal(await cache.revalidate("k", 5000, fetcher, false), "v1");
  assert.equal(calls, 1);
  // After the interval it fetches again.
  assert.equal(await cache.revalidate("k", 11_001, fetcher, false), "v2");
  assert.equal(calls, 2);
});

test("a failed refetch keeps the cached data and returns null", async () => {
  const cache = new SwrCache(10_000);
  await cache.revalidate("k", 1000, async () => "good", true);
  const result = await cache.revalidate(
    "k",
    20_000,
    async () => {
      throw new Error("offline");
    },
    true,
  );
  assert.equal(result, null);
  assert.equal(cache.get("k"), "good");
});

test("concurrent revalidations share one request", async () => {
  const cache = new SwrCache(10_000);
  let calls = 0;
  const slow = () =>
    new Promise((resolve) => {
      calls += 1;
      setTimeout(() => resolve("done"), 10);
    });
  const [a, b] = await Promise.all([
    cache.revalidate("k", 1000, slow, true),
    cache.revalidate("k", 1000, slow, true),
  ]);
  assert.equal(a, "done");
  assert.equal(b, "done");
  assert.equal(calls, 1);
});

test("invalidate clears the throttle but keeps data for instant display", async () => {
  const cache = new SwrCache(10_000);
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return `v${calls}`;
  };
  await cache.revalidate("k", 1000, fetcher, true);
  cache.invalidate();
  assert.equal(cache.get("k"), "v1");
  // An unforced call right away now refetches because the timestamp is gone.
  assert.equal(await cache.revalidate("k", 1001, fetcher, false), "v2");
  assert.equal(calls, 2);
});
