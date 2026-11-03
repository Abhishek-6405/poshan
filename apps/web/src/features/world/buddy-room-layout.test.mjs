import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("./buddy-room-layout.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const layout = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

test("all standing room spots and walk routes remain in the clear floor zone", () => {
  const spots = ["centre", "sofa", "plant", "window", "bookshelf", "bed", "door"];
  for (const spot of spots) {
    const point = layout.roomSpotPoint(spot, "idle");
    assert.equal(layout.isFloorWalkPoint(point), true, `${spot} idle spot must be on the floor`);
    const route = layout.roomWalkRoute(layout.roomSpotPoint("door", "walk"), spot);
    assert.ok(route.length >= 1);
    assert.ok(route.every(layout.isFloorWalkPoint), `${spot} route must stay clear of furniture`);
  }
  assert.equal(layout.isFloorWalkPoint({ x: 80, y: 230 }), false);
  assert.equal(layout.isFloorWalkPoint({ x: 170, y: 230 }), false);
  assert.equal(layout.isFloorWalkPoint({ x: 340, y: 250 }), false);
  assert.equal(layout.isFloorWalkPoint({ x: 400, y: 290 }), false);
});

test("only sit uses the sofa seat and only sleep uses the bed", () => {
  const sofa = layout.roomSpotPoint("sofa", "sit");
  const bed = layout.roomSpotPoint("bed", "sleep");
  assert.equal(layout.isFloorWalkPoint(sofa), false);
  assert.equal(layout.isFloorWalkPoint(bed), false);
  assert.equal(layout.isFloorWalkPoint(layout.roomSpotPoint("sofa", "walk")), true);
  assert.equal(layout.isFloorWalkPoint(layout.roomSpotPoint("bed", "idle")), true);
  assert.deepEqual(layout.roomPointToWorld(layout.worldPointToRoom([-0.5, -0.75])), [-0.5, -0.75]);
});
