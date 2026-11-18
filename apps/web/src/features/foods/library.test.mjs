import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./library.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { mergeLibrary, sortLibrary, filterLibrary, quickAddEstimate } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const nameOf = (food) => food.nameEn;

test("merge dedupes a favourite that is also a My Food as custom + favourite", () => {
  const shared = { id: "f1", nameEn: "Mom's rajma masala", isFavorite: true };
  const entries = mergeLibrary(
    [shared, { id: "f2", nameEn: "Roti", isFavorite: true }],
    [shared, { id: "f3", nameEn: "Home paneer" }],
    [{ id: "r1", name: "Dal tadka" }],
    nameOf,
  );
  assert.equal(entries.length, 4);
  const sharedEntry = entries.find((entry) => entry.key === "food:f1");
  assert.equal(sharedEntry.type, "custom");
  assert.equal(sharedEntry.isFavorite, true);
  assert.equal(entries.filter((entry) => entry.key === "food:f1").length, 1);
  const favorite = entries.find((entry) => entry.key === "food:f2");
  assert.equal(favorite.type, "favorite");
  assert.equal(favorite.isFavorite, true);
  const custom = entries.find((entry) => entry.key === "food:f3");
  assert.equal(custom.type, "custom");
  assert.equal(custom.isFavorite, false);
  const recipe = entries.find((entry) => entry.key === "recipe:r1");
  assert.equal(recipe.type, "recipe");
  assert.equal(recipe.name, "Dal tadka");
});

test("sorts alphabetically across mixed case and Devanagari, stable on ties", () => {
  const sorted = sortLibrary([
    { name: "roti", tag: 1 },
    { name: "Aloo gobi" },
    { name: "दाल" },
    { name: "Roti", tag: 2 },
    { name: "भात" },
    { name: "chai" },
  ]);
  assert.deepEqual(
    sorted.map((entry) => entry.name),
    // localeCompare with sensitivity base: Latin alphabetical, case kept
    // stable (roti before Roti because of input order), Devanagari after
    // Latin in the default locale, in script order (दाल before भात).
    ["Aloo gobi", "chai", "roti", "Roti", "दाल", "भात"],
  );
  assert.equal(sorted[2].tag, 1);
  assert.equal(sorted[3].tag, 2);
});

test("filter matches tokens case-insensitively; empty query returns all", () => {
  const entries = [
    { name: "Dal tadka" },
    { name: "Dal makhani" },
    { name: "Roti" },
  ];
  assert.equal(filterLibrary(entries, "").length, 3);
  assert.equal(filterLibrary(entries, "   ").length, 3);
  assert.deepEqual(
    filterLibrary(entries, "dal").map((entry) => entry.name),
    ["Dal tadka", "Dal makhani"],
  );
  assert.deepEqual(
    filterLibrary(entries, "DAL mak").map((entry) => entry.name),
    ["Dal makhani"],
  );
  assert.deepEqual(filterLibrary(entries, "pizza"), []);
});

test("quick add estimate: known examples and rounding", () => {
  assert.equal(quickAddEstimate(22, 11, 3), 4 * 22 + 4 * 11 + 9 * 3); // 159
  assert.equal(quickAddEstimate(0, 0, 0), 0);
  assert.equal(quickAddEstimate(10, null, null), 40);
  assert.equal(quickAddEstimate(2.5, 2.5, 1.5), Math.round(10 + 10 + 13.5)); // 34 (33.5 rounds)
});

test("quick add estimate: all-empty, negative and NaN are invalid", () => {
  assert.equal(quickAddEstimate(null, null, null), null);
  assert.equal(quickAddEstimate(undefined, undefined, undefined), null);
  assert.equal(quickAddEstimate(NaN, NaN, NaN), null);
  assert.equal(quickAddEstimate(-5, -1, -2), null);
  // One valid macro is enough; the invalid ones are ignored.
  assert.equal(quickAddEstimate(-5, 10, NaN), 40);
});
