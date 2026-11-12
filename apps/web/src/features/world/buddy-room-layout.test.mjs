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

test("3D room coordinates use X/Z at ground height and round trip through the old inverse", () => {
  const origin = layout.roomPointToWorld3D({ x: 240, y: 170 });
  assert.ok(origin.every((coordinate) => coordinate === 0));
  for (const [point, expected] of [
    [{ x: 336, y: 266 }, [1, 0, 1]],
    [{ x: 144, y: 74 }, [-1, 0, -1]],
    [{ x: 240, y: 298 }, [0, 0, 4 / 3]],
  ]) {
    assert.deepEqual(layout.roomPointToWorld3D(point), expected);
  }
  for (const point of [
    { x: 240, y: 170 }, { x: 215, y: 245 }, { x: 305, y: 315 },
    { x: 240, y: 298 }, { x: 252.5, y: 300.25 },
  ]) {
    const [x, height, z] = layout.roomPointToWorld3D(point);
    assert.equal(height, 0);
    assert.deepEqual(layout.worldPointToRoom([x, -z]), point);
  }
});

test("floor point validation includes boundaries and rejects outside and non-finite coordinates", () => {
  const { left, right, top, bottom } = layout.FLOOR_WALK_ZONE;
  for (const point of [
    { x: 240, y: 280 },
    { x: left, y: top }, { x: right, y: top },
    { x: left, y: bottom }, { x: right, y: bottom },
    { x: left, y: 280 }, { x: right, y: 280 },
    { x: 240, y: top }, { x: 240, y: bottom },
  ]) {
    assert.equal(layout.isFloorWalkPoint(point), true, JSON.stringify(point));
  }
  for (const point of [
    { x: left - 0.01, y: 280 }, { x: right + 0.01, y: 280 },
    { x: 240, y: top - 0.01 }, { x: 240, y: bottom + 0.01 },
  ]) {
    assert.equal(layout.isFloorWalkPoint(point), false, JSON.stringify(point));
  }
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.equal(layout.isFloorWalkPoint({ x: value, y: 280 }), false);
    assert.equal(layout.isFloorWalkPoint({ x: 240, y: value }), false);
  }
});

test("a clear diagonal is valid in both directions but invalid endpoints are rejected", () => {
  const start = { x: 220, y: 250 };
  const end = { x: 300, y: 310 };
  assert.equal(layout.isFloorWalkSegment(start, end), true);
  assert.equal(layout.isFloorWalkSegment(end, start), true);
  assert.equal(layout.isFloorWalkSegment(start, start), true);
  for (const invalid of [{ x: 214, y: 280 }, { x: NaN, y: 280 }]) {
    assert.equal(layout.isFloorWalkSegment(start, invalid), false);
    assert.equal(layout.isFloorWalkSegment(invalid, start), false);
  }
});

let obstacleFixtureId = 0;
async function withFloorObstacle(check) {
  // Current furniture is outside the floor zone. Isolate a synthetic obstacle
  // in a separate module instance so the real-layout tests remain independent.
  const fixture = await import(
    `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}#obstacle-${++obstacleFixtureId}`
  );
  const original = { ...fixture.FURNITURE_BOUNDS.sofa };
  try {
    Object.assign(fixture.FURNITURE_BOUNDS.sofa, {
      left: 250, right: 260, top: 275, bottom: 285,
    });
    check(fixture);
  } finally {
    Object.assign(fixture.FURNITURE_BOUNDS.sofa, original);
  }
}

test("segments reject furniture crossings and the full 6 px clearance, not just endpoints", async () => {
  await withFloorObstacle((fixture) => {
    for (const [start, end, expected] of [
      [{ x: 230, y: 260 }, { x: 280, y: 300 }, false], // Diagonal crossing.
      [{ x: 255, y: 250 }, { x: 255, y: 310 }, false], // Vertical crossing.
      [{ x: 230, y: 280 }, { x: 280, y: 280 }, false], // Horizontal crossing.
      [{ x: 230, y: 270 }, { x: 280, y: 270 }, false], // 5 px away.
      [{ x: 230, y: 269 }, { x: 280, y: 269 }, false], // Exactly 6 px away.
      [{ x: 230, y: 268 }, { x: 280, y: 268 }, true], // Beyond clearance.
      [{ x: 220, y: 250 }, { x: 235, y: 300 }, true], // Clear diagonal.
      [{ x: 245, y: 280 }, { x: 245, y: 280 }, false], // Stationary inside clearance.
    ]) {
      assert.equal(fixture.isFloorWalkPoint(start), true);
      assert.equal(fixture.isFloorWalkPoint(end), true);
      assert.equal(fixture.isFloorWalkSegment(start, end), expected, JSON.stringify([start, end]));
      assert.equal(fixture.isFloorWalkSegment(end, start), expected, JSON.stringify([end, start]));
    }
    assert.equal(fixture.isFloorWalkPoint({ x: 255, y: 280 }), false);
  });
});

test("every floor-spot route reaches every target through valid complete segments", () => {
  const spots = ["centre", "sofa", "plant", "window", "bookshelf", "bed", "door"];
  for (const from of spots) {
    const start = layout.roomSpotPoint(from, "walk");
    for (const target of spots) {
      const description = `${from} -> ${target}`;
      const route = layout.roomWalkRoute(start, target);
      assert.ok(route.length > 0, description);
      assert.deepEqual(route[0], start, description);
      assert.deepEqual(route.at(-1), layout.roomSpotPoint(target, "walk"), description);
      assert.ok(route.every(layout.isFloorWalkPoint), description);
      for (let index = 1; index < route.length; index += 1) {
        assert.equal(layout.isFloorWalkSegment(route[index - 1], route[index]), true, description);
      }
    }
  }
});

test("an unsafe route holds at its safe start instead of skipping across furniture", async () => {
  await withFloorObstacle((fixture) => {
    const start = { x: 240, y: 270 };
    const destination = fixture.roomSpotPoint("plant", "walk");
    const corridor = { x: destination.x, y: fixture.FLOOR_CORRIDOR_Y };
    assert.ok([start, corridor, destination].every(fixture.isFloorWalkPoint));
    assert.equal(fixture.isFloorWalkSegment(start, corridor), false);
    assert.deepEqual(fixture.roomWalkRoute(start, "plant"), [start]);
  });
});

test("only the matching sit/sofa and sleep/bed pairs select furniture destinations", () => {
  const actions = [
    "idle", "wave", "walk", "sit", "dance", "stretch", "sleep", "eat", "drink",
    "giggle", "jump", "high-five", "water-plant", "read", "window",
  ];
  const spots = ["centre", "sofa", "plant", "window", "bookshelf", "bed", "door"];
  assert.deepEqual(layout.roomSpotPoint("sofa", "sit"), layout.SOFA_SEAT);
  assert.deepEqual(layout.roomSpotPoint("bed", "sleep"), layout.BED_SLEEP_SPOT);
  for (const spot of spots) {
    for (const action of actions) {
      if ((spot === "sofa" && action === "sit") || (spot === "bed" && action === "sleep")) continue;
      const point = layout.roomSpotPoint(spot, action);
      const description = `${action} at ${spot}`;
      assert.notDeepEqual(point, layout.SOFA_SEAT, description);
      assert.notDeepEqual(point, layout.BED_SLEEP_SPOT, description);
      assert.equal(layout.isFloorWalkPoint(point), true, description);
    }
  }
});

test("floorExitPoint exits each side onto the floor and keeps valid points unchanged", () => {
  const { left, right, top, bottom } = layout.FLOOR_WALK_ZONE;
  const corridor = layout.FLOOR_CORRIDOR_Y;
  // Out-of-range X exits onto the corridor at the nearest side.
  assert.deepEqual(layout.floorExitPoint({ x: left - 40, y: 280 }), { x: left, y: corridor });
  assert.deepEqual(layout.floorExitPoint({ x: right + 40, y: 280 }), { x: right, y: corridor });
  // Out-of-range Y clamps to the nearest edge, keeping X.
  assert.deepEqual(layout.floorExitPoint({ x: 240, y: top - 50 }), { x: 240, y: top });
  assert.deepEqual(layout.floorExitPoint({ x: 240, y: bottom + 20 }), { x: 240, y: bottom });
  // The furniture spots leave onto the corridor.
  assert.deepEqual(layout.floorExitPoint(layout.SOFA_SEAT), { x: left, y: corridor });
  assert.deepEqual(layout.floorExitPoint(layout.BED_SLEEP_SPOT), { x: right, y: corridor });
  // Already-valid points, including the zone corners, are returned unchanged.
  for (const point of [
    { x: 240, y: 280 }, { x: left, y: top }, { x: right, y: bottom },
    { x: left, y: corridor }, { x: 260, y: bottom },
  ]) {
    assert.deepEqual(layout.floorExitPoint(point), point, JSON.stringify(point));
  }
  // Far out-of-range values still land exactly on the zone.
  assert.deepEqual(layout.floorExitPoint({ x: -1e6, y: 1e6 }), { x: left, y: corridor });
  assert.deepEqual(layout.floorExitPoint({ x: 1e6, y: -1e6 }), { x: right, y: corridor });
  assert.deepEqual(layout.floorExitPoint({ x: 240, y: 1e6 }), { x: 240, y: bottom });
  // Any in-range or out-of-range finite start resolves to a valid floor point.
  for (const x of [-1000, 0, 84, left, 240, 260, right, 400, 1000]) {
    for (const y of [-1000, 0, 170, 231, top, 287, corridor, bottom, 340, 1000]) {
      const exit = layout.floorExitPoint({ x, y });
      assert.equal(layout.isFloorWalkPoint(exit), true, JSON.stringify({ x, y, exit }));
    }
  }
});

test("roomWalkRoute recovers from furniture, out-of-zone and non-finite starts", async () => {
  const { left } = layout.FLOOR_WALK_ZONE;
  const corridor = layout.FLOOR_CORRIDOR_Y;
  // Starting on the sofa seat exits onto the corridor first.
  const fromSofa = layout.roomWalkRoute(layout.SOFA_SEAT, "centre");
  assert.deepEqual(fromSofa[0], { x: left, y: corridor });
  assert.deepEqual(fromSofa.at(-1), layout.roomSpotPoint("centre", "walk"));
  assert.ok(fromSofa.every(layout.isFloorWalkPoint));
  // Starting outside the zone clamps onto the zone edge first.
  const fromOutside = layout.roomWalkRoute({ x: 240, y: 100 }, "plant");
  assert.deepEqual(fromOutside[0], { x: 240, y: layout.FLOOR_WALK_ZONE.top });
  assert.deepEqual(fromOutside.at(-1), layout.roomSpotPoint("plant", "walk"));
  assert.ok(fromOutside.every(layout.isFloorWalkPoint));
  // A non-finite start falls back to the centre spot.
  for (const start of [{ x: NaN, y: NaN }, { x: 240, y: NaN }, { x: NaN, y: 280 }]) {
    const route = layout.roomWalkRoute(start, "door");
    assert.deepEqual(route[0], layout.roomSpotPoint("centre", "walk"), JSON.stringify(start));
    assert.ok(route.every(layout.isFloorWalkPoint), JSON.stringify(start));
  }
  // A start on in-zone furniture cannot be clamped out; it uses the centre
  // fallback, and an unreachable destination holds at the safe start.
  await withFloorObstacle((fixture) => {
    const onObstacle = { x: 255, y: 280 };
    assert.equal(fixture.isFloorWalkPoint(onObstacle), false);
    const route = fixture.roomWalkRoute(onObstacle, "door");
    assert.deepEqual(route[0], fixture.roomSpotPoint("centre", "walk"));
    const blockedStart = { x: 240, y: 270 };
    assert.deepEqual(fixture.roomWalkRoute(blockedStart, "plant"), [blockedStart]);
  });
});

test("the exported sofa seat and bed mattress constants match the drawn top surfaces", async () => {
  // RoomScene3D.tsx cannot be imported directly here (JSX plus bare module
  // imports). Compile its pre-component prelude, which defines the exported
  // constants, together with the layout source it depends on.
  const sceneSource = await readFile(new URL("./RoomScene3D.tsx", import.meta.url), "utf8");
  const preludeEnd = sceneSource.indexOf("function Block(");
  assert.ok(preludeEnd > 0, "RoomScene3D.tsx must keep its constants above the components");
  const prelude = sceneSource
    .slice(0, preludeEnd)
    .replace(/^import .*$/gm, "");
  const combined = ts.transpileModule(
    `${source}\n${prelude}\nexport const __SOFA_FOOTPRINT = sofa;\nexport const __BED_FOOTPRINT = bed;\n`,
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const scene = await import(`data:text/javascript;base64,${Buffer.from(combined).toString("base64")}`);
  // Approved heights: the buddy rests on Y 0.48 (sofa) and Y 0.46 (bed).
  assert.equal(scene.SOFA_SEAT_HEIGHT, 0.48);
  assert.equal(scene.BED_MATTRESS_HEIGHT, 0.46);
  assert.equal(scene.SOFA_SEAT_CENTRE[1], scene.SOFA_SEAT_HEIGHT);
  assert.equal(scene.BED_MATTRESS_CENTRE[1], scene.BED_MATTRESS_HEIGHT);
  // The centres sit on the furniture footprints derived from the room bounds.
  assert.equal(scene.SOFA_SEAT_CENTRE[0], scene.__SOFA_FOOTPRINT.x);
  assert.equal(scene.SOFA_SEAT_CENTRE[2], scene.__SOFA_FOOTPRINT.z + 0.06);
  assert.equal(scene.BED_MATTRESS_CENTRE[0], scene.__BED_FOOTPRINT.x);
  assert.equal(scene.BED_MATTRESS_CENTRE[2], scene.__BED_FOOTPRINT.z);
  // Both centres map back inside their furniture bounds in room coordinates.
  const sofaRoom = scene.worldPointToRoom([scene.SOFA_SEAT_CENTRE[0], -scene.SOFA_SEAT_CENTRE[2]]);
  const bedRoom = scene.worldPointToRoom([scene.BED_MATTRESS_CENTRE[0], -scene.BED_MATTRESS_CENTRE[2]]);
  const within = (point, bounds) =>
    point.x >= bounds.left && point.x <= bounds.right &&
    point.y >= bounds.top && point.y <= bounds.bottom;
  assert.ok(within(sofaRoom, scene.FURNITURE_BOUNDS.sofa), JSON.stringify(sofaRoom));
  assert.ok(within(bedRoom, scene.FURNITURE_BOUNDS.bed), JSON.stringify(bedRoom));
  // The drawn seat cushion and mattress blocks top out exactly at the
  // exported heights: centre Y offset equals half the block height.
  const seat = sceneSource.match(
    /size=\{\[sofa\.width - 0\.26, ([0-9.]+), seatDepth\]\}\s*position=\{\[SOFA_SEAT_CENTRE\[0\], SOFA_SEAT_HEIGHT - ([0-9.]+), SOFA_SEAT_CENTRE\[2\]\]\}/,
  );
  assert.ok(seat, "sofa seat cushion block must anchor to SOFA_SEAT_HEIGHT");
  assert.equal(Number(seat[1]) / 2, Number(seat[2]));
  const mattress = sceneSource.match(
    /size=\{\[bed\.width - 0\.08, ([0-9.]+), bed\.depth - 0\.05\]\}\s*position=\{\[BED_MATTRESS_CENTRE\[0\], BED_MATTRESS_HEIGHT - ([0-9.]+), BED_MATTRESS_CENTRE\[2\]\]\}/,
  );
  assert.ok(mattress, "bed mattress block must anchor to BED_MATTRESS_HEIGHT");
  assert.equal(Number(mattress[1]) / 2, Number(mattress[2]));
});
