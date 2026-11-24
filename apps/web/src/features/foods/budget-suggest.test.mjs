import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./budget-suggest.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { entryPortion, suggestForBudget, parseBudgetInput, MIN_PROTEIN_G } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const food = (name, kcalPer100g, proteinPer100g, unit = { name: "piece", gramsPerUnit: 50 }) => ({
  name,
  food: {
    nutrientsPer100g: {
      energyKcal: kcalPer100g,
      proteinG: proteinPer100g,
      carbsG: 10,
      fatG: 2,
    },
    defaultUnit: unit,
  },
  recipe: null,
});
const recipe = (name, kcal, proteinG) => ({
  name,
  food: null,
  recipe: { perServing: { energyKcal: kcal, proteinG, carbsG: 20, fatG: 5 } },
});

test("entryPortion: default portion for foods, one serving for recipes, null otherwise", () => {
  // 1 piece of 50 g at 200 kcal/100 g -> 100 kcal.
  assert.deepEqual(entryPortion(food("Roti", 200, 10)), {
    kcal: 100,
    proteinG: 5,
    carbsG: 5,
    fatG: 1,
  });
  // g units use 100 as the default quantity.
  assert.equal(
    entryPortion(food("Rice", 130, 3, { name: "g", gramsPerUnit: 1 })).kcal,
    130,
  );
  assert.equal(entryPortion(recipe("Dal", 180, 12)).kcal, 180);
  // Missing data is null, never NaN.
  assert.equal(entryPortion({ name: "x", food: { nutrientsPer100g: null, defaultUnit: { name: "g", gramsPerUnit: 1 } }, recipe: null }), null);
  assert.equal(entryPortion({ name: "x", food: { nutrientsPer100g: { energyKcal: NaN, proteinG: 1, carbsG: 1, fatG: 1 }, defaultUnit: { name: "g", gramsPerUnit: 1 } }, recipe: null }), null);
  assert.equal(entryPortion({ name: "x", food: null, recipe: { perServing: null } }), null);
  assert.equal(entryPortion({ name: "x", food: null, recipe: null }), null);
});

test("invalid budgets and empty libraries give an empty list", () => {
  const entries = [food("Roti", 200, 10)];
  for (const budget of [0, -100, NaN, null, undefined]) {
    assert.deepEqual(suggestForBudget(entries, { kcalBudget: budget, mode: "fits" }), []);
  }
  assert.deepEqual(suggestForBudget([], { kcalBudget: 400, mode: "fits" }), []);
  // Entries without data are ignored.
  assert.deepEqual(
    suggestForBudget([{ name: "x", food: null, recipe: null }], { kcalBudget: 400, mode: "fits" }),
    [],
  );
});

test("fits mode keeps entries within the budget, closest to it first", () => {
  const entries = [
    food("Small", 100, 2), // 50 kcal
    food("Big", 900, 2), // 450 kcal: over a 400 budget
    recipe("Medium", 350, 2),
    food("Close", 780, 2), // 390 kcal
  ];
  const result = suggestForBudget(entries, { kcalBudget: 400, mode: "fits" });
  assert.deepEqual(result.map((e) => e.name), ["Close", "Medium", "Small"]);
  // An exact fit ranks first.
  const exact = suggestForBudget([...entries, recipe("Exact", 400, 2)], {
    kcalBudget: 400,
    mode: "fits",
  });
  assert.equal(exact[0].name, "Exact");
});

test("protein mode ranks by protein per 100 kcal and skips low-protein entries", () => {
  const entries = [
    recipe("Paneer", 200, 18), // 9 g / 100 kcal
    recipe("Dal", 150, 9), // 6 g / 100 kcal
    recipe("Chai", 120, 4), // under 5 g: skipped
    recipe("Egg", 100, 12), // 12 g / 100 kcal
  ];
  const result = suggestForBudget(entries, { kcalBudget: 400, mode: "protein" });
  assert.deepEqual(result.map((e) => e.name), ["Egg", "Paneer", "Dal"]);
  assert.equal(MIN_PROTEIN_G, 5);
  // Protein mode still respects the calorie budget.
  const capped = suggestForBudget(entries, { kcalBudget: 160, mode: "protein" });
  assert.deepEqual(capped.map((e) => e.name), ["Egg", "Dal"]);
});

test("limit and stable name ties; input never mutated", () => {
  const entries = Array.from({ length: 12 }, (_, i) => recipe(`R${String(i).padStart(2, "0")}`, 100, 8));
  const copy = JSON.parse(JSON.stringify(entries));
  const result = suggestForBudget(entries, { kcalBudget: 400, mode: "fits" });
  assert.equal(result.length, 8);
  // Equal calories: alphabetical by name.
  assert.deepEqual(result.map((e) => e.name), copy.slice(0, 8).map((e) => e.name));
  assert.deepEqual(entries, copy);
  const limited = suggestForBudget(entries, { kcalBudget: 400, mode: "fits", limit: 3 });
  assert.equal(limited.length, 3);
});

test("budget input accepts dot and comma decimals and rejects junk", () => {
  assert.equal(parseBudgetInput("400"), 400);
  assert.equal(parseBudgetInput(" 350.5 "), 350.5);
  assert.equal(parseBudgetInput("350,5"), 350.5);
  for (const bad of ["", "-5", "0", "abc", "NaN", "1e3", "10001", "1.2.3"]) {
    assert.equal(parseBudgetInput(bad), null, bad);
  }
  assert.equal(parseBudgetInput("10000"), 10000);
});
