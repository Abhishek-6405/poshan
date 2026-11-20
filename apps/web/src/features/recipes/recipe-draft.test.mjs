import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./recipe-draft.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { mealsToRecipeDraft, MAX_RECIPE_INGREDIENTS } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const nameOf = () => "Lunch · 16 Nov";
const item = (foodId, quantity = 1, unitName = "piece") => ({ foodId, quantity, unitName });

test("a normal meal becomes ingredients, unmerged, servings 1", () => {
  const draft = mealsToRecipeDraft(
    [{ items: [item("f1", 2, "piece"), item("f2", 1, "katori"), item("f1", 2, "piece")] }],
    nameOf,
  );
  assert.deepEqual(draft.ingredients, [
    { foodId: "f1", quantity: 2, unitName: "piece" },
    { foodId: "f2", quantity: 1, unitName: "katori" },
    // Identical lines stay separate: keep user data as logged.
    { foodId: "f1", quantity: 2, unitName: "piece" },
  ]);
  assert.equal(draft.skipped, 0);
  assert.equal(draft.truncated, 0);
  assert.equal(draft.servings, 1);
  assert.equal(draft.suggestedName, "Lunch · 16 Nov");
});

test("mixed items: quick-add and recipe items are skipped, foods kept", () => {
  const draft = mealsToRecipeDraft(
    [{ items: [item(null), item("f1"), item(null)] }],
    nameOf,
  );
  assert.equal(draft.ingredients.length, 1);
  assert.equal(draft.skipped, 2);
});

test("all items skipped gives an empty draft with the count", () => {
  const draft = mealsToRecipeDraft([{ items: [item(null), item(null)] }], nameOf);
  assert.deepEqual(draft.ingredients, []);
  assert.equal(draft.skipped, 2);
});

test("over the shared limit truncates and reports the count", () => {
  const many = Array.from({ length: 55 }, (_, i) => item(`f${i}`));
  const draft = mealsToRecipeDraft([{ items: many }], nameOf);
  assert.equal(MAX_RECIPE_INGREDIENTS, 50);
  assert.equal(draft.ingredients.length, 50);
  assert.equal(draft.truncated, 5);
});

test("empty input gives an empty draft and empty name", () => {
  const draft = mealsToRecipeDraft([], nameOf);
  assert.deepEqual(draft.ingredients, []);
  assert.equal(draft.skipped, 0);
  assert.equal(draft.suggestedName, "");
});

test("multiple meals combine in order; the name comes from the first", () => {
  const draft = mealsToRecipeDraft(
    [
      { items: [item("a")] },
      { items: [item("b"), item(null)] },
    ],
    (meal) => (meal.items[0].foodId === "a" ? "Breakfast · 15 Nov" : "other"),
  );
  assert.deepEqual(
    draft.ingredients.map((i) => i.foodId),
    ["a", "b"],
  );
  assert.equal(draft.skipped, 1);
  assert.equal(draft.suggestedName, "Breakfast · 15 Nov");
});

test("withTimeout resolves fast promises and rejects slow or failing ones", async () => {
  const { withTimeout } = await import(
    `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}#timeout`
  );
  assert.equal(await withTimeout(Promise.resolve("ok"), 50), "ok");
  await assert.rejects(
    withTimeout(new Promise(() => {}), 10),
    /Timed out/,
  );
  await assert.rejects(
    withTimeout(Promise.reject(new Error("boom")), 50),
    /boom/,
  );
});
