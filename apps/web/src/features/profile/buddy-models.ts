import type { BuddyType } from "@poshan/shared";
import { shouldUseBuddy3D } from "../world/buddy-3d-support.ts";

export type Vec3 = readonly [number, number, number];
export type BuddyFrame = { viewHeight: number; target: Vec3; minViewWidth?: number };
type Anchor = { node: string; position: Vec3 };
type ModelRegistry = Readonly<Partial<Record<BuddyType, BuddyModel>>>;

export type BuddyModel = {
  url: string;
  framing: { header: BuddyFrame; collapsed: BuddyFrame; collapsedWithHat?: BuddyFrame; studio: BuddyFrame; studioWithHat?: BuddyFrame };
  scale: number;
  groundOffset: Vec3;
  yaw: number;
  studioElevation?: number;
  pose: { kind: "baked" } | { kind: "sample"; clip: string; time: number };
  anchors: Partial<Record<"headTop" | "face" | "back" | "leftHand" | "rightHand", Anchor>>;
  recolour: Partial<Record<"outfitTop" | "outfitBottom" | "shoes" | "skin", readonly string[]>>;
  fallback: "illustrated";
};

// Anchor positions are in posed model space and are converted to node space on mount.
export const buddyModels: ModelRegistry = {
  SANTRA: {
    url: "/buddies/orange/orange.glb",
    framing: {
      header: { viewHeight: 0.82, target: [0.035, 1.23, 0], minViewWidth: 0.50 },
      collapsed: { viewHeight: 0.99, target: [0.05, 1.23, 0] },
      collapsedWithHat: { viewHeight: 1.29, target: [0.035, 1.31, 0] },
      studio: { viewHeight: 1.68, target: [0, 0.73, 0], minViewWidth: 0.75 },
      studioWithHat: { viewHeight: 1.78, target: [0, 0.80, 0], minViewWidth: 0.75 },
    },
    scale: 1,
    groundOffset: [0, 0.0008, 0],
    yaw: 0,
    studioElevation: 0.16,
    pose: { kind: "sample", clip: "idle", time: 0 },
    anchors: {
      headTop: { node: "mixamorigHead", position: [0.02, 1.39, -0.045] },
      face: { node: "mixamorigHead", position: [0.033, 1.25, 0.147] },
    },
    recolour: { outfitTop: ["Hoodie_Fleece", "Hoodie_Rib"] },
    fallback: "illustrated",
  },
};

export function getBuddyModel(type: string, registry: ModelRegistry = buddyModels): BuddyModel | undefined {
  return Object.hasOwn(registry, type) ? registry[type as BuddyType] : undefined;
}

export function canRenderStaticBuddy(webgl2: boolean, softwareRenderer: boolean): boolean {
  return shouldUseBuddy3D({ webgl2, softwareRenderer, reducedMotion: false });
}

export type BuddyPresentation = "expanded" | "collapsed" | "studio";

export function buddyFrame(model: BuddyModel, mode: BuddyPresentation, hasHat: boolean): BuddyFrame {
  const { framing } = model;
  if (mode === "studio") return (hasHat ? framing.studioWithHat : undefined) ?? framing.studio;
  if (mode === "collapsed") return (hasHat ? framing.collapsedWithHat : undefined) ?? framing.collapsed;
  return framing.header;
}
