export type RoomModel = {
  enabled: boolean;
  path: string;
  target: { width: number; height: number; depth: number };
  scale: number;
  offset: [number, number, number];
  yaw: number;
  materialSlots: Readonly<Record<string, string>>;
};

// Offsets are relative to the existing furniture anchors. Yaw is in radians.
// Material values refer to colour channels resolved by the furniture mount.
export const roomModels: Readonly<Record<string, RoomModel | undefined>> = {
  sofa: { enabled: false, path: "/buddies/room/sofa.glb", target: { width: 1.41, height: .94, depth: .56 }, scale: 1, offset: [0, 0, 0], yaw: 0, materialSlots: { slot_sofa_body: "body", slot_sofa_arm: "arm" } },
  bed: { enabled: true, path: "/buddies/room/bed.glb", target: { width: 1.33, height: .68, depth: .60 }, scale: 1, offset: [0, 0, 0], yaw: 0, materialSlots: { slot_bed_frame: "frame" } },
  bookshelf: { enabled: true, path: "/buddies/room/bookshelf.glb", target: { width: .94, height: 1.58, depth: .28 }, scale: 1, offset: [0, 0, 0], yaw: 0, materialSlots: { slot_bookshelf_frame: "frame" } },
  lamp: { enabled: false, path: "/buddies/room/floor_lamp.glb", target: { width: .40, height: .90, depth: .40 }, scale: 1, offset: [0, 0, 0], yaw: 0, materialSlots: { slot_lamp_shade: "shade" } },
};
