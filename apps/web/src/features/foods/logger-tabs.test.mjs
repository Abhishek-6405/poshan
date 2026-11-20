import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./logger-tabs.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { LOGGER_TABS, loggerTabFromParam } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

test("logger tabs are in the spec order", () => {
  assert.deepEqual(LOGGER_TABS, ["scan", "search", "quick", "library", "describe"]);
});

test("old and new deep links map to the right tab", () => {
  for (const [param, expected] of [
    ["scan", "scan"],
    ["search", "search"],
    ["quick", "quick"],
    ["library", "library"],
    ["describe", "describe"],
    ["ai", "describe"],
    ["favorites", "library"],
    [null, "search"],
    ["", "search"],
    ["unknown", "search"],
  ]) {
    assert.equal(loggerTabFromParam(param), expected, String(param));
  }
});
