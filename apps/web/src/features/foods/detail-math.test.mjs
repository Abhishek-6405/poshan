import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./detail-math.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { macroCalorieShares, impactOnTargets, carbBreakdown, parsePortionInput } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("macro shares always total exactly 100", () => {
  // 10P/10C/10F -> 40/40/90 kcal: raw 23.53/23.53/52.94 forces remainders.
  const shares = macroCalorieShares(10, 10, 10);
  assert.equal(shares.protein + shares.carbs + shares.fat, 100);
  assert.deepEqual(shares, { protein: 24, carbs: 23, fat: 53 });
  // A clean split stays clean.
  assert.deepEqual(macroCalorieShares(25, 25, 0), { protein: 50, carbs: 50, fat: 0 });
  // Thirds: 100 = 34 + 33 + 33.
  const thirds = macroCalorieShares(9, 9, 4);
  assert.equal(thirds.protein + thirds.carbs + thirds.fat, 100);
});

test("macro shares are all zero when there are no macro calories", () => {
  assert.deepEqual(macroCalorieShares(0, 0, 0), { protein: 0, carbs: 0, fat: 0 });
  assert.deepEqual(macroCalorieShares(-5, 0, 0), { protein: 0, carbs: 0, fat: 0 });
  assert.deepEqual(macroCalorieShares(NaN, NaN, NaN), { protein: 0, carbs: 0, fat: 0 });
});

test("impact on targets gives real and capped percents, null without a target", () => {
  const impacts = impactOnTargets(
    { energyKcal: 2600, proteinG: 18, carbsG: 50, fatG: 0 },
    { caloriesKcal: 2000, proteinG: 100, carbsG: 200, fatG: 60 },
  );
  // Over target: real 130, ring capped at 100, never negative treatment.
  assert.deepEqual(impacts.calories, { percent: 130, capped: 100 });
  assert.deepEqual(impacts.protein, { percent: 18, capped: 18 });
  assert.deepEqual(impacts.carbs, { percent: 25, capped: 25 });
  assert.deepEqual(impacts.fat, { percent: 0, capped: 0 });
  // Missing or zero targets -> null for each affected ring.
  const none = impactOnTargets(
    { energyKcal: 100, proteinG: 1, carbsG: 1, fatG: 1 },
    null,
  );
  assert.deepEqual(none, { calories: null, protein: null, carbs: null, fat: null });
  const zero = impactOnTargets(
    { energyKcal: 100, proteinG: 1, carbsG: 1, fatG: 1 },
    { caloriesKcal: 0, proteinG: 100, carbsG: 200, fatG: 60 },
  );
  assert.equal(zero.calories, null);
  assert.notEqual(zero.protein, null);
});

test("carb breakdown scales, never goes negative, and hides without data", () => {
  // 100 g portion of a food with more fibre than carbs: net carbs clamps to 0.
  const clamped = carbBreakdown({ carbsG: 2, fiberG: 5, sugarG: 1 }, 100);
  assert.deepEqual(clamped, { carbsG: 2, fiberG: 5, sugarG: 1, netCarbsG: 0 });
  // 50 g scales by half.
  const half = carbBreakdown({ carbsG: 40, fiberG: 6, sugarG: 10 }, 50);
  assert.deepEqual(half, { carbsG: 20, fiberG: 3, sugarG: 5, netCarbsG: 17 });
  // Sugar only: no net carbs (fibre missing).
  const sugarOnly = carbBreakdown({ carbsG: 40, fiberG: null, sugarG: 12 }, 100);
  assert.deepEqual(sugarOnly, { carbsG: 40, fiberG: null, sugarG: 12, netCarbsG: null });
  // Fibre only: net carbs present, sugar null.
  const fiberOnly = carbBreakdown({ carbsG: 40, fiberG: 4 }, 100);
  assert.deepEqual(fiberOnly, { carbsG: 40, fiberG: 4, sugarG: null, netCarbsG: 36 });
  // Neither -> whole section hidden.
  assert.equal(carbBreakdown({ carbsG: 40, fiberG: null, sugarG: null }, 100), null);
  assert.equal(carbBreakdown({ carbsG: 40 }, 100), null);
  assert.equal(carbBreakdown({ carbsG: 40, fiberG: 4, sugarG: 2 }, 0), null);
});

test("portion input accepts dot and comma decimals", () => {
  assert.equal(parsePortionInput("2"), 2);
  assert.equal(parsePortionInput(" 2.5 "), 2.5);
  assert.equal(parsePortionInput("2,5"), 2.5);
  assert.equal(parsePortionInput("0.5"), 0.5);
  assert.equal(parsePortionInput(",5"), 0.5);
  assert.equal(parsePortionInput("100."), 100);
});

test("portion input rejects invalid, zero, negative and absurd values", () => {
  for (const bad of ["", "   ", "-1", "0", "0,0", "abc", "1e3", "NaN", "1.2.3", "1,2,3", "2,500.5", "100001", "--2", "2-"]) {
    assert.equal(parsePortionInput(bad), null, bad);
  }
  assert.equal(parsePortionInput("100000"), 100000);
});
