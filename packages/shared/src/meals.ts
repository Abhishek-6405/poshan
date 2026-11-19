/**
 * Meal logging schemas and helpers shared by web + API.
 */

import { z } from "zod";
import { LocalDateSchema } from "./dates";
import { RewardsSchema } from "./engagement";
import { FoodDetailSchema } from "./foods";
import { MacroAmountsSchema, NutritionSnapshotSchema } from "./nutrition";
import { CookingOilGramsSchema } from "./ai-logging";

const GlassSizeMlSchema = z.union([
  z.literal(150),
  z.literal(250),
  z.literal(350),
]);
const AddedFatGramsSchema = z.union([
  z.literal(0),
  z.literal(5),
  z.literal(10),
]);

export const MealTypeSchema = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);
export type MealType = z.infer<typeof MealTypeSchema>;

export const MEAL_TYPES: readonly MealType[] = MealTypeSchema.options;

/** Sensible default meal for an hour of the day (0–23) in the user's timezone. */
export function defaultMealTypeFor(hour: number): MealType {
  if (hour >= 4 && hour < 11) return "BREAKFAST";
  if (hour >= 11 && hour < 16) return "LUNCH";
  if (hour >= 19 && hour < 23) return "DINNER";
  return "SNACK";
}

const IsoDateTimeSchema = z.string().datetime({ offset: true });

export const MealItemInputSchema = z.union([
  z.object({
    quickAdd: z.literal(true),
    name: z.string().trim().max(100).optional(),
    energyKcal: z.number().finite().nonnegative().max(10000),
    proteinG: z.number().finite().nonnegative().max(1000).default(0),
    carbsG: z.number().finite().nonnegative().max(1000).default(0),
    fatG: z.number().finite().nonnegative().max(1000).default(0),
  }),
  z
    .object({
      foodId: z.string().uuid("Invalid food id"),
      quantity: z.number().positive("Quantity must be above zero").max(10000),
      unitName: z.string().trim().min(1).max(40),
      glassSizeMl: GlassSizeMlSchema.optional(),
      addedFatGrams: AddedFatGramsSchema.optional(),
    })
    .refine(
      (item) => item.glassSizeMl === undefined || item.unitName === "glass",
      "Glass size only applies to glass portions",
    ),
  z.object({
    recipeId: z.string().uuid("Invalid recipe id"),
    servings: z.number().positive("Servings must be above zero").max(100),
  }),
]);
export type MealItemInput = z.infer<typeof MealItemInputSchema>;

export const CreateMealRequestSchema = z.object({
  mealType: MealTypeSchema,
  loggedAt: IsoDateTimeSchema.optional(),
  notes: z.string().trim().max(300).optional(),
  items: z.array(MealItemInputSchema).min(1, "Add at least one item").max(30),
  cookingOilGrams: CookingOilGramsSchema.optional(),
});
export type CreateMealRequest = z.infer<typeof CreateMealRequestSchema>;

export const UpdateMealRequestSchema = z
  .object({
    mealType: MealTypeSchema.optional(),
    items: z
      .array(
        z.object({
          id: z.string().uuid(),
          quantity: z
            .number()
            .positive("Quantity must be above zero")
            .max(10000),
        }),
      )
      .max(30)
      .optional(),
    removeItemIds: z.array(z.string().uuid()).max(30).optional(),
  })
  .refine(
    (v) =>
      v.mealType !== undefined ||
      (v.items?.length ?? 0) > 0 ||
      (v.removeItemIds?.length ?? 0) > 0,
    "Nothing to update",
  );
export type UpdateMealRequest = z.infer<typeof UpdateMealRequestSchema>;

export const LogAgainRequestSchema = z.object({
  sourceMealLogId: z.string().uuid("Invalid meal id"),
  mealType: MealTypeSchema.optional(),
  loggedAt: IsoDateTimeSchema.optional(),
});
export type LogAgainRequest = z.infer<typeof LogAgainRequestSchema>;

export const MealRangeQuerySchema = z
  .object({ from: LocalDateSchema, to: LocalDateSchema })
  .refine((q) => q.from <= q.to, "`from` must be on or before `to`");
export type MealRangeQuery = z.infer<typeof MealRangeQuerySchema>;

export const ParseMealTextRequestSchema = z.object({
  text: z.string().trim().min(1, "Type what you ate").max(500),
});
export type ParseMealTextRequest = z.infer<typeof ParseMealTextRequestSchema>;

// --- Responses (nutrition values are rounded for display) ---

export const MealItemSchema = z.object({
  id: z.string().uuid(),
  foodId: z.string().nullable(),
  recipeId: z.string().nullable(),
  name: z.string(),
  iconId: z.string().nullable().optional(),
  isQuickAdd: z.boolean().optional(),
  nameHi: z.string().nullable().optional(),
  nameMr: z.string().nullable().optional(),
  quantity: z.number(),
  unitName: z.string(),
  nutrition: NutritionSnapshotSchema,
});
export type MealItem = z.infer<typeof MealItemSchema>;

export const MealLogSchema = z.object({
  id: z.string().uuid(),
  mealType: MealTypeSchema,
  loggedAt: z.string(),
  localDate: z.string(),
  /** Placed on a past day after the fact; nutrition only, no XP or streak. */
  isBackfilled: z.boolean().default(false),
  notes: z.string().nullable(),
  items: z.array(MealItemSchema),
  totals: NutritionSnapshotSchema,
});
export type MealLog = z.infer<typeof MealLogSchema>;

export const DaySummarySchema = z.object({
  date: z.string(),
  timezone: z.string(),
  meals: z.array(MealLogSchema),
  totals: NutritionSnapshotSchema,
  targets: MacroAmountsSchema.nullable(),
  remaining: MacroAmountsSchema.nullable(),
  /** User said they forgot to log something; the metabolism engine skips this day. */
  incomplete: z.boolean(),
});
export type DaySummary = z.infer<typeof DaySummarySchema>;

export const SetDayStatusRequestSchema = z.object({ incomplete: z.boolean() });
export type SetDayStatusRequest = z.infer<typeof SetDayStatusRequestSchema>;

export const MealResponseSchema = z.object({
  meal: MealLogSchema.nullable(),
  day: DaySummarySchema,
  rewards: RewardsSchema.optional(),
});
export type MealResponse = z.infer<typeof MealResponseSchema>;

export const MealsListResponseSchema = z.object({
  meals: z.array(MealLogSchema),
});
export type MealsListResponse = z.infer<typeof MealsListResponseSchema>;

export const ParsedMealSuggestionSchema = z.object({
  text: z.string(),
  query: z.string(),
  quantity: z.number(),
  unitName: z.string().nullable(),
  /** false when the written unit did not fit the food, so the user should check it. */
  unitMatched: z.boolean(),
  food: FoodDetailSchema.nullable(),
});
export type ParsedMealSuggestion = z.infer<typeof ParsedMealSuggestionSchema>;

export const ParseMealTextResponseSchema = z.object({
  suggestions: z.array(ParsedMealSuggestionSchema),
});
export type ParseMealTextResponse = z.infer<typeof ParseMealTextResponseSchema>;
