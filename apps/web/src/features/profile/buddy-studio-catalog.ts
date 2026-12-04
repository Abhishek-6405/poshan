import { BuddyTypeSchema, type BuddyType, type ShopItem, type WorldState } from "@poshan/shared";

export const categories = ["outfit", "buddy"] as const;
export const defaultCategory = categories[0];
export type Category = typeof categories[number];
export type Selection = Partial<Record<Category, string>>;

const outfitLabels = new Map([
  ["green-kurta", "Green"],
  ["saffron-kurta", "Saffron"],
  ["cricket-jersey", "Blue"],
  ["mango-season", "Mango"],
]);

export function studioItemLabel(item: Pick<ShopItem, "slot" | "code" | "name">): string {
  return (item.slot === "outfit" ? outfitLabels.get(item.code) : undefined) ?? item.name;
}

export function studioItems(world: WorldState | null, unavailable: boolean) {
  const items = world?.shop.filter((item) => item.slot === "outfit" && outfitLabels.has(item.code)) ?? [];
  return { items, status: !world ? unavailable ? "unavailable" : "loading" : items.length ? "ready" : "empty" };
}

export function studioBuddies(current: BuddyType) {
  return BuddyTypeSchema.options.map((type) => ({ type, current: type === current }));
}

export function selectStudioItem(previous: Selection, category: Category, id: string): Selection {
  return { ...previous, [category]: id };
}
