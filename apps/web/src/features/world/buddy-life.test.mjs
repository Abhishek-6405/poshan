import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(
  new URL("./buddy-life.ts", import.meta.url),
  "utf8",
);
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const life = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

test("device time selects morning, lamps and sleep; entry always waves", () => {
  for (const [hour, expected] of [
    [5, "night"],
    [6, "morning"],
    [11, "day"],
    [18, "evening"],
    [22, "night"],
  ]) {
    const now = new Date(2026, 9, 27, hour);
    assert.equal(life.daylightAt(now), expected);
    assert.equal(life.chooseBuddyLife({ now, opening: true }).action, "wave");
  }
  assert.equal(
    life.chooseBuddyLife({ now: new Date(2026, 9, 27, 23) }).action,
    "sleep",
  );
  assert.equal(
    life.chooseBuddyLife({ now: new Date(2026, 9, 27, 8), random: 0 }).action,
    "stretch",
  );
});
test("only today's unseen, nonfuture logs trigger positive activities", () => {
  const now = new Date(2026, 9, 27, 12);
  const events = [
    { key: "old", at: new Date(2026, 9, 26, 12).toISOString(), action: "eat" },
    { key: "meal", at: new Date(2026, 9, 27, 10).toISOString(), action: "eat" },
    {
      key: "water",
      at: new Date(2026, 9, 27, 11).toISOString(),
      action: "drink",
    },
    {
      key: "future",
      at: new Date(2026, 9, 28, 12).toISOString(),
      action: "walk",
    },
  ];
  assert.equal(life.chooseBuddyLife({ now, events }).eventKey, "water");
  assert.equal(
    life.chooseBuddyLife({ now, events, seen: new Set(["water"]) }).action,
    "eat",
  );
  assert.equal(
    life.chooseBuddyLife({ now, events, seen: new Set(["water", "meal"]) })
      .eventKey,
    undefined,
  );
  assert.equal(
    life.chooseBuddyLife({
      now,
      events: [{ key: "steps", at: now.toISOString(), action: "walk" }],
    }).action,
    "walk",
  );
});
test("plant grows at streak thresholds without a negative state", () => {
  assert.deepEqual(
    [-1, 0, 2, 3, 6, 7, 13, 14, 29, 30].map(life.plantStage),
    [0, 0, 0, 1, 1, 2, 2, 3, 3, 4],
  );
});
test("festival windows include boundaries and do not repeat lunar dates in other years", () => {
  assert.equal(life.roomSeason(new Date(2026, 10, 6)).festival, "diwali");
  assert.equal(life.roomSeason(new Date(2026, 10, 11)).festival, "diwali");
  assert.equal(life.roomSeason(new Date(2026, 10, 12)).festival, null);
  assert.equal(life.roomSeason(new Date(2026, 2, 4)).festival, "holi");
  assert.equal(life.roomSeason(new Date(2026, 8, 14)).festival, "ganpati");
  assert.equal(life.roomSeason(new Date(2026, 9, 11)).festival, "navratri");
  assert.equal(life.roomSeason(new Date(2028, 10, 6)).festival, null);
  assert.equal(life.roomSeason(new Date(2026, 6, 1)).rain, true);
  assert.equal(life.roomSeason(new Date(2026, 11, 1)).rain, false);
});
