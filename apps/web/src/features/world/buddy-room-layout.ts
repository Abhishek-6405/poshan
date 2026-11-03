import type { BuddyAction, RoomSpot } from "./buddy-life.ts";

export type RoomPoint = { x: number; y: number };
export type WorldPoint = [number, number];

export const ROOM_VIEWBOX = { width: 480, height: 340 } as const;
export const FLOOR_WALK_ZONE = {
  left: 215,
  right: 305,
  top: 245,
  bottom: 315,
} as const;
export const FLOOR_CORRIDOR_Y = 296;

export const FURNITURE_BOUNDS = {
  sofa: { left: 20, right: 155, top: 190, bottom: 271 },
  lamp: { left: 145, right: 192, top: 170, bottom: 256 },
  plant: { left: 320, right: 365, top: 218, bottom: 264 },
  bed: { left: 342, right: 470, top: 264, bottom: 322 },
  bookshelf: { left: 370, right: 460, top: 70, bottom: 222 },
} as const;

const FLOOR_SPOTS: Record<RoomSpot, RoomPoint> = {
  centre: { x: 240, y: 298 },
  sofa: { x: 220, y: 292 },
  plant: { x: 295, y: 286 },
  window: { x: 230, y: 270 },
  bookshelf: { x: 300, y: 286 },
  bed: { x: 295, y: 296 },
  door: { x: 220, y: 292 },
};

export const SOFA_SEAT = { x: 84, y: 231 } as const;
export const BED_SLEEP_SPOT = { x: 405, y: 287 } as const;

export function isFloorWalkPoint(point: RoomPoint): boolean {
  if (
    point.x < FLOOR_WALK_ZONE.left ||
    point.x > FLOOR_WALK_ZONE.right ||
    point.y < FLOOR_WALK_ZONE.top ||
    point.y > FLOOR_WALK_ZONE.bottom
  )
    return false;
  return !Object.values(FURNITURE_BOUNDS).some(
    (bounds) =>
      point.x >= bounds.left &&
      point.x <= bounds.right &&
      point.y >= bounds.top &&
      point.y <= bounds.bottom,
  );
}

export function roomSpotPoint(spot: RoomSpot, action: BuddyAction): RoomPoint {
  if (spot === "sofa" && action === "sit") return SOFA_SEAT;
  if (spot === "bed" && action === "sleep") return BED_SLEEP_SPOT;
  return FLOOR_SPOTS[spot];
}

export function roomPointToWorld(point: RoomPoint): WorldPoint {
  return [
    (point.x - ROOM_VIEWBOX.width / 2) / 96,
    (170 - point.y) / 96,
  ];
}

export function worldPointToRoom(point: WorldPoint): RoomPoint {
  return {
    x: point[0] * 96 + ROOM_VIEWBOX.width / 2,
    y: 170 - point[1] * 96,
  };
}

export function floorExitPoint(from: RoomPoint): RoomPoint {
  if (from.x < FLOOR_WALK_ZONE.left)
    return { x: FLOOR_WALK_ZONE.left, y: FLOOR_CORRIDOR_Y };
  if (from.x > FLOOR_WALK_ZONE.right)
    return { x: FLOOR_WALK_ZONE.right, y: FLOOR_CORRIDOR_Y };
  if (from.y < FLOOR_WALK_ZONE.top)
    return { x: from.x, y: FLOOR_WALK_ZONE.top };
  if (from.y > FLOOR_WALK_ZONE.bottom)
    return { x: from.x, y: FLOOR_WALK_ZONE.bottom };
  return from;
}

export function roomWalkRoute(from: RoomPoint, target: RoomSpot): RoomPoint[] {
  const start = isFloorWalkPoint(from) ? from : floorExitPoint(from);
  const destination = FLOOR_SPOTS[target];
  const corridor = { x: destination.x, y: FLOOR_CORRIDOR_Y };
  return [start, corridor, destination].filter(isFloorWalkPoint);
}
