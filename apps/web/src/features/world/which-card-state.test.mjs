import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("./which-card-state.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { cardState } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
);

function states({ correctId, pickedId, answered = true } = {}) {
  return ["left", "right"].map((cardId) =>
    cardState({ cardId, correctId, pickedId, answered }),
  );
}

test("a right pick marks only the winner as both correct and picked", () => {
  assert.deepEqual(states({ correctId: "left", pickedId: "left" }), [
    { state: "correct", picked: true },
    { state: "incorrect", picked: false },
  ]);
});

test("a wrong pick does not change which card is correct", () => {
  assert.deepEqual(states({ correctId: "right", pickedId: "left" }), [
    { state: "incorrect", picked: true },
    { state: "correct", picked: false },
  ]);
});

test("unanswered cards stay idle even if their IDs match the winner or pick", () => {
  assert.deepEqual(states({ correctId: "left", pickedId: "right", answered: false }), [
    { state: "idle", picked: false },
    { state: "idle", picked: true },
  ]);
});

test("a tie marks both cards as correct without inventing a pick", () => {
  assert.deepEqual(states({ correctId: null }), [
    { state: "correct", picked: false },
    { state: "correct", picked: false },
  ]);
});

test("missing pick still reveals the winner and the lower card", () => {
  assert.deepEqual(states({ correctId: "right" }), [
    { state: "incorrect", picked: false },
    { state: "correct", picked: false },
  ]);
});

test("missing winner keeps both cards neutral and preserves the pick", () => {
  assert.deepEqual(states({ pickedId: "right" }), [
    { state: "correct", picked: false },
    { state: "correct", picked: true },
  ]);
});
