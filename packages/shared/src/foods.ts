/**
 * Food schemas, diet matching and search ranking shared by web + API.
 */

import { z } from "zod";
import type { DietType } from "./profile";
import { RecipeSummarySchema } from "./recipes";

export const FoodSourceSchema = z.enum([
  "IFCT",
  "USDA",
  "OPEN_FOOD_FACTS",
  "CUSTOM",
  "USER_RECIPE",
  "INDB",
]);
export type FoodSource = z.infer<typeof FoodSourceSchema>;
export const FoodDataStatusSchema = z.enum([
  "ESTIMATED",
  "SOURCED",
  "EXPERT_VERIFIED",
  "USER_ENTERED",
]);
export type FoodDataStatus = z.infer<typeof FoodDataStatusSchema>;
export function hasCompleteFoodMacros<
  T extends {
    energyKcal: number | null;
    proteinG: number | null;
    carbsG: number | null;
    fatG: number | null;
  },
>(
  nutrients: T | null | undefined,
): nutrients is T & {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
} {
  return Boolean(
    nutrients &&
    [
      nutrients.energyKcal,
      nutrients.proteinG,
      nutrients.carbsG,
      nutrients.fatG,
    ].every((value) => typeof value === "number" && Number.isFinite(value)),
  );
}

/** false means "not known to be", so unknown foods never match a strict diet. */
export const DietTagsSchema = z.object({
  isVegetarian: z.boolean(),
  isVegan: z.boolean(),
  isJain: z.boolean(),
  containsEgg: z.boolean(),
  containsMeat: z.boolean(),
});
export type DietTags = z.infer<typeof DietTagsSchema>;

/** Whether a food fits a diet type. Vegetarian here means no meat, fish or egg. */
export function matchesDiet(tags: DietTags, dietType: DietType): boolean {
  switch (dietType) {
    case "NON_VEGETARIAN":
      return true;
    case "VEGETARIAN":
      return tags.isVegetarian;
    case "EGGETARIAN":
      return tags.isVegetarian || (tags.containsEgg && !tags.containsMeat);
    case "JAIN":
      return tags.isJain;
    case "VEGAN":
      return tags.isVegan;
  }
}

// --- Response shapes ---

export const NutrientsPer100gSchema = z.object({
  energyKcal: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
  fiberG: z.number().nullable(),
  sugarG: z.number().nullable(),
  sodiumMg: z.number().nullable(),
});

export const ServingUnitSchema = z.object({
  id: z.string(),
  name: z.string(),
  gramsPerUnit: z.number(),
  isDefault: z.boolean(),
});
export type ServingUnit = z.infer<typeof ServingUnitSchema>;

export const FoodSummarySchema = z.object({
  id: z.string().uuid(),
  nameEn: z.string(),
  iconId: z.string().nullable().optional(),
  foodGroup: z.string().nullable().optional(),
  isMyFood: z.boolean().optional(),
  nameHi: z.string().nullable(),
  nameMr: z.string().nullable(),
  aliases: z.array(z.string()),
  brand: z.string().nullable(),
  source: FoodSourceSchema,
  barcode: z.string().nullable(),
  isVerified: z.boolean(),
  dataStatus: FoodDataStatusSchema.optional(),
  sourceName: z.string().nullable().optional(),
  sourceCode: z.string().nullable().optional(),
  reviewNote: z.string().nullable().optional(),
  isIndian: z.boolean(),
  dietTags: DietTagsSchema,
  /** null when the user has not set a diet type. */
  matchesDiet: z.boolean().nullable(),
  isFavorite: z.boolean(),
  defaultUnit: ServingUnitSchema.nullable(),
  nutrientsPer100g: NutrientsPer100gSchema.nullable(),
});
export type FoodSummary = z.infer<typeof FoodSummarySchema>;

export const FoodDetailSchema = FoodSummarySchema.extend({
  servingUnits: z.array(ServingUnitSchema),
});
export type FoodDetail = z.infer<typeof FoodDetailSchema>;

// --- Requests & responses ---

export const FoodSearchQuerySchema = z.object({
  q: z.string().trim().min(1, "Type something to search").max(80),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type FoodSearchQuery = z.infer<typeof FoodSearchQuerySchema>;

export const FoodSearchResponseSchema = z.object({
  items: z.array(FoodSummarySchema),
  /** The user's own recipes that match, shown as "My recipe". */
  recipes: z.array(RecipeSummarySchema).default([]),
});
export type FoodSearchResponse = z.infer<typeof FoodSearchResponseSchema>;

export const FoodDetailResponseSchema = z.object({ food: FoodDetailSchema });
export type FoodDetailResponse = z.infer<typeof FoodDetailResponseSchema>;

export const MyFoodsResponseSchema = z.object({
  items: z.array(FoodDetailSchema),
});
export const FoodHistoryEntrySchema = z.object({
  food: FoodSummarySchema,
  quantity: z.number(),
  unitName: z.string(),
});
export const FoodHistorySchema = z.object({
  recent: z.array(FoodHistoryEntrySchema),
  picks: z.array(FoodHistoryEntrySchema),
  hour: z.number(),
});
export type FoodHistory = z.infer<typeof FoodHistorySchema>;

/** EAN-8, UPC-A (12), EAN-13 or GTIN-14. */
export const BarcodeSchema = z
  .string()
  .trim()
  .regex(/^\d{8}$|^\d{12,14}$/, "A barcode is 8, 12, 13 or 14 digits");

export const BarcodeNotFoundReasonSchema = z.enum([
  "NOT_FOUND",
  "INCOMPLETE",
  "UNAVAILABLE",
]);
export type BarcodeNotFoundReason = z.infer<typeof BarcodeNotFoundReasonSchema>;

export const BarcodeLookupResponseSchema = z.discriminatedUnion("found", [
  z.object({
    found: z.literal(true),
    food: FoodDetailSchema,
    /** "database" when we already had it, "open_food_facts" when fetched just now. */
    from: z.enum(["database", "open_food_facts"]),
  }),
  z.object({
    found: z.literal(false),
    reason: BarcodeNotFoundReasonSchema,
    message: z.string(),
  }),
]);
export type BarcodeLookupResponse = z.infer<typeof BarcodeLookupResponseSchema>;

export const AddFavoriteRequestSchema = z.object({
  foodId: z.string().uuid("Invalid food id"),
});
export type AddFavoriteRequest = z.infer<typeof AddFavoriteRequestSchema>;

export const AddFavoriteResponseSchema = z.object({
  favorite: z.object({ foodId: z.string().uuid(), createdAt: z.string() }),
});
export type AddFavoriteResponse = z.infer<typeof AddFavoriteResponseSchema>;

export const FavoritesListResponseSchema = z.object({
  items: z.array(FoodSummarySchema),
});
export type FavoritesListResponse = z.infer<typeof FavoritesListResponseSchema>;

// --- Search ranking ---

/** Results scoring below this are treated as noise. */
export const MIN_SEARCH_SCORE = 0.3 as const;

/** Results must also score at least this fraction of the best match. */
export const RELATIVE_SEARCH_CUTOFF = 0.5 as const;

/** Lowercase, Unicode-normalised, punctuation collapsed to single spaces. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

function trigramsOf(text: string): Set<string> {
  const grams = new Set<string>();
  for (const word of text.split(" ")) {
    if (!word) continue;
    // Same padding as PostgreSQL pg_trgm: two spaces before, one after.
    const chars = Array.from(`  ${word} `);
    for (let i = 0; i + 2 < chars.length; i += 1) {
      grams.add(`${chars[i]}${chars[i + 1]}${chars[i + 2]}`);
    }
  }
  return grams;
}

/** Trigram similarity (0–1), matching pg_trgm's similarity() on normalised text. */
export function trigramSimilarity(a: string, b: string): number {
  const left = trigramsOf(normalizeSearchText(a));
  const right = trigramsOf(normalizeSearchText(b));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const gram of left) if (right.has(gram)) shared += 1;
  return shared / (left.size + right.size - shared);
}

/** How well one piece of text (a name or alias) matches the query, 0–1. */
export function scoreText(query: string, text: string): number {
  const q = normalizeSearchText(query);
  const t = normalizeSearchText(text);
  if (!q || !t) return 0;
  if (t === q) return 1;
  if (t.startsWith(q)) return 0.9;
  const words = t.split(" ");
  if (words.some((w) => w.startsWith(q))) return 0.85;
  if (q.length >= 3 && t.includes(q)) return 0.75;
  // A fuzzy hit on the whole name beats the same hit on one word of a longer name.
  const wordBest = Math.max(...words.map((w) => trigramSimilarity(q, w)));
  return Math.max(
    trigramSimilarity(q, t),
    words.length > 1 ? wordBest * 0.95 : wordBest,
  );
}

export type RankableFood = {
  nameEn: string;
  nameHi: string | null;
  nameMr: string | null;
  aliases: string[];
  isVerified: boolean;
  dataStatus?: FoodDataStatus;
  reviewNote?: string | null;
  dietTags: DietTags;
};

function foodDataCheckOrder(food: RankableFood): number {
  if (
    food.reviewNote?.startsWith("INDB value needs review") ||
    food.reviewNote?.startsWith("INDB value failed plausibility check")
  )
    return 0;
  if (food.dataStatus === "SOURCED" || food.dataStatus === "EXPERT_VERIFIED")
    return 2;
  return 1;
}

function foodFailedPlausibilityCheck(food: RankableFood): boolean {
  return Boolean(
    food.reviewNote?.startsWith("INDB value needs review") ||
    food.reviewNote?.startsWith("INDB value failed plausibility check"),
  );
}

function shareFoodName(a: RankableFood, b: RankableFood): boolean {
  const aName = normalizeSearchText(a.nameEn);
  const bName = normalizeSearchText(b.nameEn);
  if (aName === bName) return true;
  const genericNames = new Set([
    "masala",
    "paneer",
    "rice",
    "aloo",
    "potato",
    "roti",
    "dosa",
    "dal",
    "curd",
    "chai",
    "tea",
    "chicken",
    "egg",
    "curry",
    "plain",
    "tadka",
    "baghar",
    "fry",
  ]);
  const isUsefulSingleName = (name: string) =>
    name.split(" ").length === 1 && !genericNames.has(name);
  const matchesSingleNameAlias = (name: string, aliases: string[]) =>
    isUsefulSingleName(name) &&
    aliases.some((alias) =>
      normalizeSearchText(alias)
        .split(" ")
        .some(
          (word) =>
            !genericNames.has(word) && trigramSimilarity(name, word) >= 0.55,
        ),
    );
  return (
    a.aliases.some((alias) => normalizeSearchText(alias) === bName) ||
    b.aliases.some((alias) => normalizeSearchText(alias) === aName) ||
    matchesSingleNameAlias(aName, b.aliases) ||
    matchesSingleNameAlias(bName, a.aliases)
  );
}

/** Best match across the English, Hindi and Marathi names and all aliases. */
export function scoreFoodMatch(query: string, food: RankableFood): number {
  const texts = [food.nameEn, food.nameHi, food.nameMr, ...food.aliases].filter(
    (t): t is string => Boolean(t),
  );
  return Math.max(0, ...texts.map((t) => scoreText(query, t)));
}

/**
 * Orders search candidates: foods that fit the user's diet first,
 * then by match quality, then verified before unverified, then by name.
 */
export function rankFoodSearchResults<T extends RankableFood>(
  query: string,
  candidates: T[],
  dietType: DietType | null,
  limit: number,
): T[] {
  const normalizedQuery = normalizeSearchText(query);
  const matchesExactName = (food: RankableFood) =>
    normalizeSearchText(food.nameEn) === normalizedQuery;
  const scored = candidates.map((food) => ({
    food,
    score: scoreFoodMatch(query, food),
    fits: dietType ? matchesDiet(food.dietTags, dietType) : true,
  }));
  const best = Math.max(0, ...scored.map((entry) => entry.score));
  const cutoff = Math.max(MIN_SEARCH_SCORE, best * RELATIVE_SEARCH_CUTOFF);

  const matched = scored
    .filter((entry) => entry.score >= cutoff)
    .sort(
      (a, b) =>
        Number(b.fits) - Number(a.fits) ||
        Number(matchesExactName(b.food)) - Number(matchesExactName(a.food)) ||
        b.score - a.score ||
        Number(b.food.isVerified) - Number(a.food.isVerified) ||
        a.food.nameEn.localeCompare(b.food.nameEn),
    );
  const clusters: number[][] = [];
  for (let index = 0; index < matched.length; index += 1) {
    const entry = matched[index];
    if (!entry) continue;
    const cluster = clusters.find((indexes) =>
      indexes.some((other) => {
        const otherEntry = matched[other];
        return otherEntry ? shareFoodName(entry.food, otherEntry.food) : false;
      }),
    );
    if (cluster) cluster.push(index);
    else clusters.push([index]);
  }
  for (const indexes of clusters.filter((cluster) => cluster.length > 1)) {
    const ordered = indexes
      .flatMap((index) => (matched[index] ? [matched[index]] : []))
      .sort(
        (a, b) =>
          Number(foodFailedPlausibilityCheck(a.food)) -
            Number(foodFailedPlausibilityCheck(b.food)) ||
          Number(matchesExactName(b.food)) - Number(matchesExactName(a.food)) ||
          Number(b.fits) - Number(a.fits) ||
          foodDataCheckOrder(b.food) - foodDataCheckOrder(a.food) ||
          b.score - a.score ||
          Number(b.food.isVerified) - Number(a.food.isVerified) ||
          a.food.nameEn.localeCompare(b.food.nameEn),
      );
    indexes.forEach((index, order) => {
      const replacement = ordered[order];
      if (replacement) matched[index] = replacement;
    });
  }
  return matched.slice(0, limit).map((entry) => entry.food);
}
