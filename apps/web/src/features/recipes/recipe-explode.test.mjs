import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./recipe-explode.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { explodeRecipe, MAX_MEAL_ITEMS, MIN_EXPLODE_QUANTITY } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const recipe = (servings, ingredients) => ({ servings, ingredients });
const ing = (id, quantity, unitName = "piece") => ({
  id,
  foodId: `food-${id}`,
  quantity,
  unitName,
});

test("one serving of a 4-serving recipe scales by a quarter", () => {
  const { items, tooMany } = explodeRecipe(
    recipe(4, [ing("a", 2, "katori"), ing("b", 8, "piece")]),
    1,
    new Set(),
  );
  assert.deepEqual(items, [
    { foodId: "food-a", quantity: 0.5, unitName: "katori" },
    { foodId: "food-b", quantity: 2, unitName: "piece" },
  ]);
  assert.equal(tooMany, false);
});

test("half and double servings scale and round to 2 decimals", () => {
  const half = explodeRecipe(recipe(1, [ing("a", 1.5)]), 0.5, new Set());
  assert.deepEqual(half.items[0].quantity, 0.75);
  const double = explodeRecipe(recipe(1, [ing("a", 1.5)]), 2, new Set());
  assert.equal(double.items[0].quantity, 3);
  // Odd servings like 3 of a 4-serving recipe: 2 * 3/4 = 1.5.
  const odd = explodeRecipe(recipe(4, [ing("a", 2)]), 3, new Set());
  assert.equal(odd.items[0].quantity, 1.5);
});

test("fractional pieces round to at most 2 decimals, never to zero", () => {
  // 1 piece * 1/3 = 0.333... -> 0.33.
  const third = explodeRecipe(recipe(3, [ing("a", 1)]), 1, new Set());
  assert.equal(third.items[0].quantity, 0.33);
  // A tiny amount never collapses below the minimum.
  const tiny = explodeRecipe(recipe(1000, [ing("a", 1)]), 1, new Set());
  assert.equal(tiny.items[0].quantity, MIN_EXPLODE_QUANTITY);
});

test("excluded ingredients are skipped; all excluded gives no items", () => {
  const some = explodeRecipe(
    recipe(1, [ing("a", 1), ing("b", 2), ing("c", 3)]),
    1,
    new Set(["b"]),
  );
  assert.deepEqual(
    some.items.map((i) => i.foodId),
    ["food-a", "food-c"],
  );
  const none = explodeRecipe(
    recipe(1, [ing("a", 1)]),
    1,
    new Set(["a"]),
  );
  assert.deepEqual(none.items, []);
  assert.equal(none.tooMany, false);
});

test("more than 30 resulting items flags tooMany", () => {
  const many = Array.from({ length: 31 }, (_, i) => ing(`i${i}`, 1));
  const result = explodeRecipe(recipe(1, many), 1, new Set());
  assert.equal(result.items.length, 31);
  assert.equal(result.tooMany, true);
  // Excluding below the cap clears the flag.
  const fewer = explodeRecipe(recipe(1, many), 1, new Set(["i0"]));
  assert.equal(fewer.items.length, MAX_MEAL_ITEMS);
  assert.equal(fewer.tooMany, false);
});

test("zero, negative or NaN servings give no items and never NaN", () => {
  for (const servings of [0, -1, NaN]) {
    assert.deepEqual(explodeRecipe(recipe(4, [ing("a", 2)]), servings, new Set()), {
      items: [],
      tooMany: false,
    });
  }
  // A broken recipe servings value is also safe.
  assert.deepEqual(explodeRecipe(recipe(0, [ing("a", 2)]), 1, new Set()), {
    items: [],
    tooMany: false,
  });
});
