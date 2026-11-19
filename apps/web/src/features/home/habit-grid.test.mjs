import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./habit-grid.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { lastNDates, buildWeighInGrid, buildFoodGrid, thisWeekCount } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("lastNDates is oldest to newest across month boundaries and timezones", () => {
  const dates = lastNDates("2026-12-02", "Asia/Kolkata", 5);
  assert.deepEqual(dates, [
    "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02",
  ]);
  assert.equal(lastNDates("2026-11-19", "Asia/Kolkata", 30).length, 30);
  // 20:00 UTC is already the next day in Kolkata.
  assert.equal(
    lastNDates("2026-11-19T20:00:00.000Z", "Asia/Kolkata", 2).at(-1),
    "2026-11-20",
  );
  // Ordering strictly ascending, no NaN-ish entries.
  const thirty = lastNDates("2026-03-05", "Asia/Kolkata", 30);
  for (let index = 1; index < thirty.length; index += 1)
    assert.ok(thirty[index] > thirty[index - 1]);
  assert.ok(thirty.every((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)));
});

test("weigh-in grid marks logged dates; empty logs give an empty grid", () => {
  const dates = ["2026-11-17", "2026-11-18", "2026-11-19"];
  assert.deepEqual(buildWeighInGrid([], dates), [false, false, false]);
  assert.deepEqual(
    buildWeighInGrid(
      [{ localDate: "2026-11-17" }, { localDate: "2026-11-19" }, { localDate: "2026-10-01" }],
      dates,
    ),
    [true, false, true],
  );
  assert.deepEqual(
    buildWeighInGrid([{ localDate: "2026-11-17" }, { localDate: "2026-11-18" }, { localDate: "2026-11-19" }], dates),
    [true, true, true],
  );
});

test("food grid: back-filled-only days are not done; mixed days are", () => {
  const dates = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19"];
  const grid = buildFoodGrid(
    [
      // 16th: only a back-filled meal -> not done.
      { localDate: "2026-11-16", isBackfilled: true, items: [1] },
      // 17th: one real and one back-filled -> done.
      { localDate: "2026-11-17", isBackfilled: true, items: [1] },
      { localDate: "2026-11-17", isBackfilled: false, items: [1] },
      // 18th: real meal but no items -> not done.
      { localDate: "2026-11-18", isBackfilled: false, items: [] },
      // 19th: missing flag counts as real -> done.
      { localDate: "2026-11-19", items: [1, 2] },
    ],
    dates,
  );
  assert.deepEqual(grid, [false, true, false, true]);
  assert.deepEqual(buildFoodGrid([], dates), [false, false, false, false]);
});

test("this-week count uses the last 7 dots", () => {
  assert.equal(thisWeekCount([]), 0);
  assert.equal(thisWeekCount([true, true]), 2);
  const thirty = Array(23).fill(true).concat([true, false, true, false, true, false, true]);
  assert.equal(thisWeekCount(thirty), 4);
  assert.equal(thisWeekCount(Array(30).fill(true)), 7);
  assert.ok(Number.isFinite(thisWeekCount([false])));
});
