import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./nutrition-week.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { weekDays, sumMealsByDate, weekTotals, weekAverages, barHeights } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("weekDays returns the last 7 local dates ending today", () => {
  assert.deepEqual(weekDays("2026-11-19", "Asia/Kolkata"), [
    "2026-11-13", "2026-11-14", "2026-11-15", "2026-11-16",
    "2026-11-17", "2026-11-18", "2026-11-19",
  ]);
  // Month boundary.
  assert.deepEqual(weekDays("2026-12-02", "Asia/Kolkata").at(0), "2026-11-26");
  // An ISO instant resolves through the timezone: 20:00 UTC is already the
  // 20th in Kolkata.
  assert.equal(
    weekDays("2026-11-19T20:00:00.000Z", "Asia/Kolkata").at(-1),
    "2026-11-20",
  );
});

test("sumMealsByDate fills missing days with zero and tolerates null totals", () => {
  const dates = ["2026-11-18", "2026-11-19"];
  const byDate = sumMealsByDate(
    [
      { localDate: "2026-11-19", totals: { energyKcal: 500, proteinG: 20, carbsG: 60, fatG: 10 } },
      { localDate: "2026-11-19", totals: { energyKcal: 300, proteinG: 10, carbsG: 30, fatG: 12 } },
      { localDate: "2026-11-18", totals: null },
      { localDate: "2026-11-01", totals: { energyKcal: 999, proteinG: 1, carbsG: 1, fatG: 1 } }, // outside range
      { localDate: "2026-11-19", totals: { energyKcal: NaN, proteinG: undefined } },
    ],
    dates,
  );
  assert.deepEqual(byDate["2026-11-19"], { energyKcal: 800, proteinG: 30, carbsG: 90, fatG: 22 });
  assert.deepEqual(byDate["2026-11-18"], { energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  assert.equal(Object.keys(byDate).length, 2);
});

test("week totals and averages (averages over logged days only)", () => {
  const byDate = {
    a: { energyKcal: 1000, proteinG: 50, carbsG: 100, fatG: 30 },
    b: { energyKcal: 2000, proteinG: 70, carbsG: 200, fatG: 50 },
    c: { energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  };
  assert.deepEqual(weekTotals(byDate), { energyKcal: 3000, proteinG: 120, carbsG: 300, fatG: 80 });
  assert.deepEqual(weekAverages(byDate), { energyKcal: 1500, proteinG: 60, carbsG: 150, fatG: 40 });
  assert.deepEqual(
    weekAverages({ c: { energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 } }),
    { energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
});

test("bar heights scale to the target and cap at 1", () => {
  assert.deepEqual(barHeights([0, 1000, 2000, 3000], 2000), [0, 0.5, 1, 1]);
  // No target: scales to the maximum value instead.
  assert.deepEqual(barHeights([500, 1000], null), [0.5, 1]);
  // All-zero values with no target never divide by zero.
  assert.deepEqual(barHeights([0, 0], 0), [0, 0]);
  assert.deepEqual(barHeights([NaN, 1000], 1000), [0, 1]);
});
