/**
 * Pure helpers for the grouped, multi-select Search tab. Self-contained so
 * the node --test file can run them without a bundler.
 */

export const SEARCH_GROUPS = ["history", "custom", "branded", "common"] as const;
export type SearchGroupKey = (typeof SEARCH_GROUPS)[number];

type GroupableFood = {
  id: string;
  isMyFood?: boolean;
  brand: string | null;
};

/**
 * Assigns each food to exactly one group, first match wins: From history,
 * Custom (my foods), Branded, Common. Keeps the incoming order inside each
 * group, drops duplicates by id and omits empty groups.
 */
export function groupResults<T extends GroupableFood>(
  items: readonly T[],
  historyIds: ReadonlySet<string>,
): { key: SearchGroupKey; items: T[] }[] {
  const buckets: Record<SearchGroupKey, T[]> = {
    history: [],
    custom: [],
    branded: [],
    common: [],
  };
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const key: SearchGroupKey = historyIds.has(item.id)
      ? "history"
      : item.isMyFood
        ? "custom"
        : item.brand !== null
          ? "branded"
          : "common";
    buckets[key].push(item);
  }
  return SEARCH_GROUPS.filter((key) => buckets[key].length > 0).map((key) => ({
    key,
    items: buckets[key],
  }));
}

export type HighlightSegment = { text: string; matched: boolean };

/**
 * Splits text into plain and matched segments for safe <mark> rendering.
 * Case-insensitive, every query token highlighted, regex metacharacters
 * treated as literals. An empty query returns one plain segment.
 */
export function highlightSegments(
  text: string,
  query: string,
): HighlightSegment[] {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!text || tokens.length === 0) return [{ text, matched: false }];
  const pattern = new RegExp(tokens.join("|"), "giu");
  const segments: HighlightSegment[] = [];
  let index = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > index)
      segments.push({ text: text.slice(index, match.index), matched: false });
    if (match[0]) segments.push({ text: match[0], matched: true });
    index = match.index + match[0].length;
  }
  if (index < text.length)
    segments.push({ text: text.slice(index), matched: false });
  return segments.length ? segments : [{ text, matched: false }];
}

type Per100g = {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export type NutritionLine = {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  grams: number;
  quantity: number;
  unitName: string;
};

/** Numbers for the "140 kcal · 22P · 3F · 11C · 42 g · 2 piece" row line. */
export function nutritionLine(
  per100g: Per100g | null,
  unit: { name: string; gramsPerUnit: number } | null,
  quantity: number,
): NutritionLine | null {
  if (!per100g || !unit || !(quantity > 0)) return null;
  const grams = quantity * unit.gramsPerUnit;
  const scale = grams / 100;
  return {
    kcal: Math.round(per100g.energyKcal * scale),
    proteinG: Math.round(per100g.proteinG * scale),
    fatG: Math.round(per100g.fatG * scale),
    carbsG: Math.round(per100g.carbsG * scale),
    grams: Math.round(grams),
    quantity,
    unitName: unit.name,
  };
}

/** createMeal accepts at most 30 items in one call. */
export const SELECTION_CAP = 30;

export type SelectionEntry = {
  foodId: string;
  quantity: number;
  unitName: string;
  kcal: number | null;
};

/**
 * Adds or removes one food. Returns the same map when the cap stops an add,
 * with capped true so the caller can explain calmly.
 */
export function toggleSelection(
  selection: ReadonlyMap<string, SelectionEntry>,
  entry: SelectionEntry,
): { selection: Map<string, SelectionEntry>; capped: boolean } {
  const next = new Map(selection);
  if (next.has(entry.foodId)) {
    next.delete(entry.foodId);
    return { selection: next, capped: false };
  }
  if (next.size >= SELECTION_CAP)
    return { selection: new Map(selection), capped: true };
  next.set(entry.foodId, entry);
  return { selection: next, capped: false };
}

/** Total calories of the selection; entries without nutrition count 0. */
export function selectionTotalKcal(
  selection: ReadonlyMap<string, SelectionEntry>,
): number {
  let total = 0;
  for (const entry of selection.values()) total += entry.kcal ?? 0;
  return Math.round(total);
}
