import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./search-groups.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const {
  groupResults,
  highlightSegments,
  nutritionLine,
  toggleSelection,
  selectionTotalKcal,
  SELECTION_CAP,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const food = (id, over = {}) => ({ id, brand: null, ...over });

test("groups in order, one group per food, first match wins, server order kept", () => {
  const history = new Set(["h1", "both"]);
  const groups = groupResults(
    [
      food("c2"),
      food("b1", { brand: "Amul" }),
      food("h1"),
      food("m1", { isMyFood: true }),
      // In history AND custom AND branded: history wins.
      food("both", { isMyFood: true, brand: "Amul" }),
      food("c1"),
      food("m2", { isMyFood: true, brand: "Nestle" }), // custom beats branded
    ],
    history,
  );
  assert.deepEqual(
    groups.map((g) => [g.key, g.items.map((i) => i.id)]),
    [
      ["history", ["h1", "both"]],
      ["custom", ["m1", "m2"]],
      ["branded", ["b1"]],
      ["common", ["c2", "c1"]],
    ],
  );
});

test("duplicate ids are dropped and empty groups omitted", () => {
  const groups = groupResults([food("a"), food("a"), food("a")], new Set());
  assert.deepEqual(groups, [{ key: "common", items: [food("a")] }]);
  assert.deepEqual(groupResults([], new Set(["x"])), []);
});

test("highlight matches case-insensitively and per token", () => {
  assert.deepEqual(highlightSegments("Masala Dosa", "dosa"), [
    { text: "Masala ", matched: false },
    { text: "Dosa", matched: true },
  ]);
  assert.deepEqual(highlightSegments("dal makhani", "dal mak"), [
    { text: "dal", matched: true },
    { text: " ", matched: false },
    { text: "mak", matched: true },
    { text: "hani", matched: false },
  ]);
});

test("highlight is safe for regex characters and empty queries", () => {
  assert.deepEqual(highlightSegments("Roti (plain)", "(plain)"), [
    { text: "Roti ", matched: false },
    { text: "(plain)", matched: true },
  ]);
  // Metacharacters never widen the match.
  assert.deepEqual(highlightSegments("Paneer", ".*"), [
    { text: "Paneer", matched: false },
  ]);
  assert.deepEqual(highlightSegments("Paneer", ""), [
    { text: "Paneer", matched: false },
  ]);
  assert.deepEqual(highlightSegments("Paneer", "   "), [
    { text: "Paneer", matched: false },
  ]);
  assert.deepEqual(highlightSegments("", "dal"), [{ text: "", matched: false }]);
});

test("nutrition line scales the default portion", () => {
  const line = nutritionLine(
    { energyKcal: 297, proteinG: 9.5, carbsG: 51, fatG: 5.5 },
    { name: "piece", gramsPerUnit: 40 },
    2,
  );
  assert.deepEqual(line, {
    kcal: 238,
    proteinG: 8,
    fatG: 4,
    carbsG: 41,
    grams: 80,
    quantity: 2,
    unitName: "piece",
  });
  assert.equal(nutritionLine(null, { name: "g", gramsPerUnit: 1 }, 100), null);
  assert.equal(
    nutritionLine({ energyKcal: 1, proteinG: 0, carbsG: 0, fatG: 0 }, null, 1),
    null,
  );
});

test("selection toggles, caps at 30 and totals calories", () => {
  const entry = (id, kcal) => ({ foodId: id, quantity: 1, unitName: "piece", kcal });
  let selection = new Map();
  ({ selection } = toggleSelection(selection, entry("a", 120)));
  ({ selection } = toggleSelection(selection, entry("b", 80)));
  assert.equal(selection.size, 2);
  assert.equal(selectionTotalKcal(selection), 200);
  // Toggling again removes.
  ({ selection } = toggleSelection(selection, entry("a", 120)));
  assert.equal(selection.size, 1);
  assert.equal(selectionTotalKcal(selection), 80);
  // Unknown kcal counts as 0.
  ({ selection } = toggleSelection(selection, entry("c", null)));
  assert.equal(selectionTotalKcal(selection), 80);
  // Fill to the cap.
  for (let i = 0; selection.size < SELECTION_CAP; i += 1)
    ({ selection } = toggleSelection(selection, entry(`fill-${i}`, 10)));
  assert.equal(selection.size, 30);
  const atCap = toggleSelection(selection, entry("overflow", 10));
  assert.equal(atCap.capped, true);
  assert.equal(atCap.selection.size, 30);
  assert.equal(atCap.selection.has("overflow"), false);
  // Removal still works at the cap.
  const removed = toggleSelection(selection, entry("b", 80));
  assert.equal(removed.capped, false);
  assert.equal(removed.selection.size, 29);
});
