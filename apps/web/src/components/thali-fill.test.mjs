import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./thali-fill.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { thaliFill, THALI_MIN_FILL } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

test("thali fill rules", () => {
  // Zero consumed shows nothing.
  assert.equal(thaliFill(0, 100), 0);
  // 10% consumed is lifted to the minimum visible fill.
  assert.equal(thaliFill(10, 100), THALI_MIN_FILL);
  // Proportional once above the minimum.
  assert.equal(thaliFill(50, 100), 0.5);
  // 100% fills exactly.
  assert.equal(thaliFill(100, 100), 1);
  // Over target caps at 1 (neutral, never overflowing).
  assert.equal(thaliFill(180, 100), 1);
  // Missing, zero or invalid targets show an empty bowl, never NaN.
  assert.equal(thaliFill(50, null), 0);
  assert.equal(thaliFill(50, undefined), 0);
  assert.equal(thaliFill(50, 0), 0);
  assert.equal(thaliFill(50, NaN), 0);
  assert.equal(thaliFill(NaN, 100), 0);
  assert.equal(thaliFill(-5, 100), 0);
  for (const value of [thaliFill(1, 3), thaliFill(2, 3)])
    assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
});
