import { BuddyTypeSchema, type BuddyType, type WorldState } from "@poshan/shared";

export const categories = ["outfit", "hat", "accessory", "buddy"] as const;
export type Category = typeof categories[number];
export type Selection = Partial<Record<Category, string>>;

const supported = {
  outfit: ["green-kurta", "saffron-kurta", "cricket-jersey", "mango-season"],
  hat: ["buddy-cap"],
  accessory: ["sunglasses"],
};

export function studioItems(world: WorldState | null, unavailable: boolean, category: Exclude<Category, "buddy">) {
  const items = world?.shop.filter((item) => item.slot === category && supported[category].includes(item.code)) ?? [];
  return { items, status: !world ? unavailable ? "unavailable" : "loading" : items.length ? "ready" : "empty" };
}

export function studioBuddies(current: BuddyType) {
  return BuddyTypeSchema.options.map((type) => ({ type, current: type === current }));
}

export function selectStudioItem(previous: Selection, category: Category, id: string): Selection {
  return { ...previous, [category]: id };
}
