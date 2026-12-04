import type { BuddyType, ShopItem, WorldState } from "@poshan/shared";
import type { StageClothes } from "./BuddyStageCanvas.tsx";
import type { BuddyModel } from "./buddy-models.ts";
import { studioItems } from "./buddy-studio-catalog.ts";

export type StudioPreview = { outfit?: string | null };
export type PreviewControls = {
  applied: StudioPreview;
  clothes: StageClothes;
  available: boolean;
  onSelect: (id: string | null) => void;
  onReset: () => void;
};
export const emptyPreview: Readonly<StudioPreview> = Object.freeze({});
export type PreviewSession = { opener: HTMLButtonElement | null; type: BuddyType; overrides: StudioPreview };

export function syncPreviewSession(session: PreviewSession, opener: PreviewSession["opener"], type: BuddyType): PreviewSession {
  return session.opener === opener && session.type === type ? session : { opener, type, overrides: emptyPreview };
}

function previewColour(item: ShopItem): string | undefined {
  if (/^#[\da-f]{6}$/i.test(item.color)) return item.color;
  switch (item.code) {
    case "green-kurta": return "#2F8F6F";
    case "saffron-kurta": return "#E8841F";
    case "cricket-jersey": return "#328CB8";
    case "mango-season": return "#F6A93B";
    default: return undefined;
  }
}

export function canPreviewOutfit(model: BuddyModel | undefined, ready: boolean): boolean {
  return ready && Boolean(model?.recolour.outfitTop?.length);
}

export function confirmedStageClothes(world: WorldState | null): StageClothes {
  return {
    outfit: world?.shop.find((item) => item.equipped && item.slot === "outfit")?.color,
    hat: world?.shop.find((item) => item.equipped && item.slot === "hat")?.color,
    accessory: world?.shop.find((item) => item.equipped && item.slot === "accessory")?.color,
  };
}

export function effectiveStageAppearance(
  studio: boolean, confirmed: StageClothes, world: WorldState | null, overrides: StudioPreview,
  model: BuddyModel | undefined, ready: boolean,
) {
  if (!studio) return { clothes: confirmed, applied: emptyPreview };
  const id = overrides.outfit;
  if (id !== undefined && canPreviewOutfit(model, ready)) {
    if (id === null) return { clothes: {}, applied: { outfit: null } };
    const item = studioItems(world, false).items.find((candidate) => candidate.id === id);
    if (item) return { clothes: { outfit: previewColour(item) }, applied: { outfit: id } };
  }
  return { clothes: { outfit: confirmed.outfit }, applied: emptyPreview };
}
