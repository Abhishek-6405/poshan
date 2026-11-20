import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./insight-series.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { lastNPoints, sparklinePath, sparklinePoints, weeklySeries, weeklyChange } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("lastNPoints keeps order, skips nulls and takes the tail", () => {
  const trend = [
    { trendKg: 70 }, { trendKg: null }, { trendKg: 69.5 },
    { trendKg: 69.2 }, { trendKg: NaN }, { trendKg: 69 },
  ];
  assert.deepEqual(lastNPoints(trend, 3), [69.5, 69.2, 69]);
  assert.deepEqual(lastNPoints(trend, 10), [70, 69.5, 69.2, 69]);
  assert.deepEqual(lastNPoints([], 7), []);
});

test("sparkline path: empty, single dot, flat line, no NaN, comma-free", () => {
  assert.equal(sparklinePath([], 100, 40, 4), "");
  // One point: a bare move at the horizontal centre.
  assert.equal(sparklinePath([70], 100, 40, 4), "M 50 20");
  assert.deepEqual(sparklinePoints([70], 100, 40, 4), [{ x: 50, y: 20 }]);
  // Equal values: a flat centred line, no division by zero.
  assert.equal(sparklinePath([70, 70, 70], 100, 40, 4), "M 4 20 L 50 20 L 96 20");
  // Rising values go from the bottom to the top of the padded box.
  const rising = sparklinePath([1, 2, 3], 100, 40, 4);
  assert.equal(rising, "M 4 36 L 50 20 L 96 4");
  for (const path of [rising, sparklinePath([69.123, 70.456], 90, 30, 2)]) {
    assert.ok(!path.includes("NaN"), path);
    assert.ok(!path.includes(","), path);
  }
});

test("weekly series sorts oldest to newest, ignores nulls, takes the tail", () => {
  const history = [
    { weekStartDate: "2026-11-16", blendedTdee: 2550 },
    { weekStartDate: "2026-11-02", blendedTdee: 2500 },
    { weekStartDate: "2026-11-09", blendedTdee: null },
    { weekStartDate: "2026-10-26", blendedTdee: 2480 },
  ];
  assert.deepEqual(weeklySeries(history, 8), [2480, 2500, 2550]);
  assert.deepEqual(weeklySeries(history, 2), [2500, 2550]);
  assert.deepEqual(weeklySeries([], 8), []);
});

test("weekly change is the signed last-step difference or null", () => {
  assert.equal(weeklyChange([2500, 2550]), 50);
  assert.equal(weeklyChange([2550, 2500.4]), -50);
  assert.equal(weeklyChange([2500]), null);
  assert.equal(weeklyChange([]), null);
});
