import { z } from "zod";
import { FoodDetailSchema, FoodSummarySchema } from "./foods";
import type { DietType } from "./profile";
import type { FestivalMode } from "./planning";
import { calculatePortionNutrition, type NutrientsPer100g } from "./nutrition";

export const AI_PORTION_UNIT_NAMES = [
  "katori",
  "piece",
  "plate",
  "glass",
  "spoon",
  "handful",
  "g",
  "ml",
] as const;
export const AiPortionUnitSchema = z.enum(AI_PORTION_UNIT_NAMES);
export type AiPortionUnit = z.infer<typeof AiPortionUnitSchema>;

export const IdentifiedMealPartSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    quantity: z.number().finite().min(0.25).max(20),
    unitName: AiPortionUnitSchema,
    cookedWithOil: z.boolean(),
    confidence: z.number().finite().min(0).max(1),
  })
  .strict();
export type IdentifiedMealPart = z.infer<typeof IdentifiedMealPartSchema>;

export const IdentifiedMealItemSchema = IdentifiedMealPartSchema.extend({
  parts: z.array(IdentifiedMealPartSchema).max(10).optional(),
}).strict();
export const IdentifiedMealSchema = z
  .object({ items: z.array(IdentifiedMealItemSchema).max(12) })
  .strict();
export type IdentifiedMealItem = z.infer<typeof IdentifiedMealItemSchema>;
export type IdentifiedMeal = z.infer<typeof IdentifiedMealSchema>;

export const PhotoNutritionSchema = z.object({
  grams: z.number().nonnegative(),
  energyKcal: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  carbsG: z.number().nonnegative(),
  fatG: z.number().nonnegative(),
  fiberG: z.number().nonnegative().nullable(),
});
export type PhotoNutrition = z.infer<typeof PhotoNutritionSchema>;

export const PhotoScanItemSchema = z.object({
  id: z.string(),
  query: z.string(),
  seenName: z.string(),
  quantity: z.number().positive(),
  unitName: z.string(),
  unitMatched: z.boolean(),
  cookedWithOil: z.boolean(),
  confidence: z.number().min(0).max(1),
  matchQuality: z.number().min(0).max(1).nullable(),
  alternatives: z.array(FoodSummarySchema).max(3),
  food: FoodDetailSchema.nullable(),
  nutrition: PhotoNutritionSchema.nullable(),
});
export type PhotoScanItem = z.infer<typeof PhotoScanItemSchema>;

export function needsPhotoConfirmation(input: {
  seenName: string;
  matchedName: string | null;
  confidence: number;
  hasMainDish: boolean;
}): boolean {
  const itemName = `${input.seenName} ${input.matchedName ?? ""}`;
  const possibleTopping =
    input.hasMainDish && /\bbhel(?:\s+puri)?\b/i.test(itemName);
  return input.confidence < 0.6 || possibleTopping;
}

export function adjustPieceCount(count: number, delta: -1 | 1): number {
  return Math.min(20, Math.max(1, count + delta));
}

export const PhotoLoggingStatusSchema = z.object({
  available: z.boolean(),
  noticeAccepted: z.boolean(),
  scansRemaining: z.number().int().nonnegative(),
  dailyLimit: z.number().int().positive(),
});
export type PhotoLoggingStatus = z.infer<typeof PhotoLoggingStatusSchema>;

export const PhotoScanResponseSchema = z.object({
  items: z.array(PhotoScanItemSchema),
  targets: z
    .object({
      caloriesKcal: z.number(),
      proteinG: z.number(),
      carbsG: z.number(),
      fatG: z.number(),
    })
    .nullable(),
  tip: z.string().nullable(),
  scansRemaining: z.number().int().nonnegative(),
});
export type PhotoScanResponse = z.infer<typeof PhotoScanResponseSchema>;

export const PhotoScanStatusSchema = z.enum([
  "queued",
  "finding_dishes",
  "matching_foods",
  "calculating",
  "done",
  "failed",
]);
export type PhotoScanStatus = z.infer<typeof PhotoScanStatusSchema>;
export const PhotoScanJobSchema = z.object({
  scanId: z.string().uuid(),
  status: PhotoScanStatusSchema,
  result: PhotoScanResponseSchema.nullable(),
  error: z.string().nullable(),
});
export type PhotoScanJob = z.infer<typeof PhotoScanJobSchema>;

export const OIL_CHOICES = {
  LESS: 2.5,
  NORMAL: 5,
  EXTRA: 10,
} as const;
export const CookingOilGramsSchema = z.union([
  z.literal(OIL_CHOICES.LESS),
  z.literal(OIL_CHOICES.NORMAL),
  z.literal(OIL_CHOICES.EXTRA),
]);
export type CookingOilGrams = z.infer<typeof CookingOilGramsSchema>;

export type MealNutritionTotals = {
  grams: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
};

export function photoFoodNutrition(
  nutrients: NutrientsPer100g,
  quantity: number,
  gramsPerUnit: number,
): PhotoNutrition {
  const portion = calculatePortionNutrition(nutrients, quantity, gramsPerUnit);
  return {
    ...portion.exact,
    grams: portion.grams,
  };
}

export function photoMealTotals(
  items: { nutrition: PhotoNutrition | null; include: boolean }[],
  oilGrams = 0,
): MealNutritionTotals {
  const included = items.filter((item) => item.include);
  const matched = included.flatMap((item) =>
    item.nutrition ? [item.nutrition] : [],
  );
  const allMatchedHaveFiber =
    matched.length > 0 &&
    matched.length === included.length &&
    matched.every((item) => item.fiberG !== null);
  return {
    grams: matched.reduce((sum, item) => sum + item.grams, 0) + oilGrams,
    energyKcal:
      matched.reduce((sum, item) => sum + item.energyKcal, 0) + oilGrams * 9,
    proteinG: matched.reduce((sum, item) => sum + item.proteinG, 0),
    carbsG: matched.reduce((sum, item) => sum + item.carbsG, 0),
    fatG: matched.reduce((sum, item) => sum + item.fatG, 0) + oilGrams,
    fiberG: allMatchedHaveFiber
      ? matched.reduce((sum, item) => sum + (item.fiberG ?? 0), 0)
      : null,
  };
}

export function percentOfTarget(
  value: number,
  target: number | null | undefined,
): number | null {
  return target && target > 0 ? Math.round((value / target) * 100) : null;
}

export function smartMealTip(
  diet: DietType | null,
  proteinG: number,
  dailyProteinTargetG: number | null,
  festival: FestivalMode | null = null,
): string | null {
  if (
    !dailyProteinTargetG ||
    dailyProteinTargetG <= 0 ||
    proteinG >= dailyProteinTargetG * 0.25
  ) {
    return null;
  }
  if (festival && festival !== "RAMADAN") {
    return diet === "VEGAN"
      ? "Consider suitable nuts and seeds for your fasting tradition; ingredient lists need review."
      : "Curd or plain paneer may fit your fasting tradition; ingredient lists need review.";
  }
  switch (diet ?? "NON_VEGETARIAN") {
    case "VEGAN":
      return "A katori of dal or chickpeas could add some plant protein.";
    case "JAIN":
      return "A little curd or paneer could add more protein, if you enjoy it.";
    case "VEGETARIAN":
      return "A little curd, paneer or dal could add more protein, if you enjoy it.";
    case "EGGETARIAN":
      return "An egg, curd or dal could add more protein, if you enjoy it.";
    case "NON_VEGETARIAN":
      return "Dal, egg or chicken could add more protein, if you enjoy it.";
  }
}

export const PhotoNoticeAckSchema = z
  .object({ accepted: z.literal(true) })
  .strict();
export const PhotoSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(80),
});
