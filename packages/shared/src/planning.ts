import { z } from "zod";
import type { Sex } from "./constants";

export const FestivalModeSchema = z.enum([
  "NAVRATRI",
  "EKADASHI",
  "RAMADAN",
  "UPVAS",
]);
export type FestivalMode = z.infer<typeof FestivalModeSchema>;
export const FESTIVAL_RULES: Record<
  FestivalMode,
  { allowed: string; avoided: string }
> = {
  NAVRATRI: {
    allowed:
      "Sabudana, kuttu, rajgira, samak rice, fruit, dairy, nuts, sendha namak",
    avoided: "Regular grains, pulses, onion, garlic, eggs and meat",
  },
  EKADASHI: {
    allowed: "Fruit, dairy, nuts, sabudana, kuttu, rajgira, samak rice",
    avoided: "Regular grains, pulses, onion, garlic, eggs and meat",
  },
  UPVAS: {
    allowed: "Fruit, dairy, nuts, sabudana, kuttu, rajgira, samak rice",
    avoided: "Regular grains, pulses, onion, garlic, eggs and meat",
  },
  RAMADAN: {
    allowed: "Foods matching your diet; sehri and iftar meal timing",
    avoided: "Daytime meal reminders; rules vary by household",
  },
};
export const LifestyleSettingsSchema = z
  .object({
    festivalMode: FestivalModeSchema.nullable(),
    festivalStart: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((value) => {
        const date = new Date(`${value}T12:00:00Z`);
        return (
          Number.isFinite(date.getTime()) &&
          date.toISOString().slice(0, 10) === value
        );
      }, "Choose a real calendar date.")
      .nullable(),
    festivalEnd: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((value) => {
        const date = new Date(`${value}T12:00:00Z`);
        return (
          Number.isFinite(date.getTime()) &&
          date.toISOString().slice(0, 10) === value
        );
      }, "Choose a real calendar date.")
      .nullable(),
    fastingReminders: z.boolean(),
    stepsGoal: z.number().int().min(1000).max(50000),
    waterGoalGlasses: z.number().int().min(1).max(20),
  })
  .superRefine((value, context) => {
    if (
      value.festivalMode &&
      (!value.festivalStart ||
        !value.festivalEnd ||
        value.festivalStart > value.festivalEnd)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Choose a valid festival date range.",
      });
    }
  });
export type LifestyleSettings = z.infer<typeof LifestyleSettingsSchema>;
export function activeFestival(
  settings: Pick<
    LifestyleSettings,
    "festivalMode" | "festivalStart" | "festivalEnd"
  >,
  date: string,
): FestivalMode | null {
  return settings.festivalMode &&
    settings.festivalStart &&
    settings.festivalEnd &&
    date >= settings.festivalStart &&
    date <= settings.festivalEnd
    ? settings.festivalMode
    : null;
}
export function festivalAllows(
  modes: string[],
  mode: FestivalMode | null,
): boolean {
  return !mode || mode === "RAMADAN" || modes.includes(mode);
}
export function isPlainFastingStaple(name: string): boolean {
  return /^(banana|apple|orange|guava|papaya|mango|lemon|almonds?|peanuts?|cashews?|walnuts?|milk|curd|paneer|ghee)( \((raw|whole|plain)\))?$/i.test(
    name.trim(),
  );
}
export function fastingSafeCalories(
  current: number,
  previous: number | null,
  sex: Sex | null,
): number {
  return Math.max(current, previous ?? current, sex === "FEMALE" ? 1200 : 1500);
}
export const MICRO_KEYS = [
  "ironMg",
  "vitaminB12Mcg",
  "vitaminDMcg",
  "calciumMg",
  "fiberG",
] as const;
export type MicroKey = (typeof MICRO_KEYS)[number];
export const MICRO_LABELS: Record<MicroKey, string> = {
  ironMg: "Iron",
  vitaminB12Mcg: "Vitamin B12",
  vitaminDMcg: "Vitamin D",
  calciumMg: "Calcium",
  fiberG: "Fibre",
};

// Source: ICMR-NIN, Nutrient Requirements for Indians (2020), RDA summary tables.
// Needs review: non-pregnant/lactating reference groups only; fibre is a dietary goal, not an RDA.
export function indianRda(
  age: number,
  sex: Sex | null,
): Record<MicroKey, number> {
  const female = sex === "FEMALE";
  if (age < 10)
    return {
      ironMg: age < 4 ? 8 : age < 7 ? 11 : 15,
      calciumMg: age < 4 ? 500 : 550,
      vitaminB12Mcg: age < 4 ? 1.2 : age < 7 ? 1.5 : 1.8,
      vitaminDMcg: 15,
      fiberG: 20,
    };
  if (age < 13)
    return {
      ironMg: female ? 28 : 16,
      calciumMg: 850,
      vitaminB12Mcg: 2.2,
      vitaminDMcg: 15,
      fiberG: 30,
    };
  if (age < 16)
    return {
      ironMg: female ? 30 : 22,
      calciumMg: 1000,
      vitaminB12Mcg: 2.2,
      vitaminDMcg: 15,
      fiberG: 30,
    };
  if (age < 19)
    return {
      ironMg: female ? 32 : 26,
      calciumMg: 1050,
      vitaminB12Mcg: 2.2,
      vitaminDMcg: 15,
      fiberG: 30,
    };
  return {
    ironMg: female && age < 50 ? 29 : 19,
    calciumMg: age >= 60 ? 1200 : 1000,
    vitaminB12Mcg: 2.2,
    vitaminDMcg: 15,
    fiberG: 30,
  };
}
export function nutrientCoverage(values: (number | null)[], target: number) {
  const known = values.filter((value): value is number => value !== null);
  return {
    percent: known.length
      ? Math.round(
          (100 * known.reduce((sum, value) => sum + value, 0)) / target,
        )
      : null,
    missing: values.length - known.length,
    known: known.length,
  };
}
export function habitPercent(value: number, goal: number): number {
  return Math.min(100, Math.round((100 * value) / goal));
}
export const StepsRequestSchema = z
  .object({ steps: z.number().int().min(0).max(100000) })
  .strict();
export const PlanRequestSchema = z
  .object({ budgetInr: z.number().int().min(100).max(50000) })
  .strict();
export const PriceRequestSchema = z
  .object({ foodId: z.string().uuid(), priceInr: z.number().min(0).max(5000) })
  .strict();
export const IngredientSchema = z.object({
  name: z.string(),
  grams: z.number().nonnegative(),
});
export type Ingredient = z.infer<typeof IngredientSchema>;
export const PlanItemSchema = z.object({
  foodId: z.string().nullable(),
  recipeId: z.string().nullable(),
  name: z.string(),
  nameHi: z.string().nullable().optional(),
  nameMr: z.string().nullable().optional(),
  grams: z.number().positive(),
  priceInr: z.number().nonnegative(),
  standardPriceInr: z.number().nonnegative().optional(),
  servingGrams: z.number().positive().optional(),
  ownPrice: z.boolean().optional(),
  ingredients: z.array(IngredientSchema),
});
export const PlannedMealSchema = z.object({
  mainId: z.string(),
  name: z.string(),
  nameHi: z.string().nullable().optional(),
  nameMr: z.string().nullable().optional(),
  mealType: z.enum(["BREAKFAST", "LUNCH", "SNACK", "DINNER"]),
  label: z.string(),
  items: z.array(PlanItemSchema),
  caloriesKcal: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
  costInr: z.number(),
});
export type PlannedMeal = z.infer<typeof PlannedMealSchema>;
export const PlanTargetsSchema = z.object({
  caloriesKcal: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
});
export const PlanSchema = z.object({
  id: z.string().optional(),
  weekStart: z.string(),
  budgetInr: z.number(),
  costInr: z.number(),
  mode: FestivalModeSchema.nullable(),
  targets: PlanTargetsSchema,
  dayModes: z.array(FestivalModeSchema.nullable()).length(7).optional(),
  dayTargets: z.array(PlanTargetsSchema).length(7).optional(),
  days: z.array(z.array(PlannedMealSchema)).length(7),
  grocery: z.array(
    z.object({ name: z.string(), grams: z.number(), checked: z.boolean() }),
  ),
});
export type WeeklyPlan = z.infer<typeof PlanSchema>;
export function combineGroceries(meals: PlannedMeal[]) {
  const totals = new Map<string, number>();
  for (const meal of meals)
    for (const item of meal.items)
      for (const ingredient of item.ingredients)
        totals.set(
          ingredient.name,
          (totals.get(ingredient.name) ?? 0) + ingredient.grams,
        );
  return [...totals]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, grams]) => ({
      name,
      grams: Math.round(grams),
      checked: false,
    }));
}
export const InsightsSchema = z.object({
  settings: LifestyleSettingsSchema,
  steps: z.number(),
  waterGlasses: z.number(),
  nutrients: z.array(
    z.object({
      key: z.enum(MICRO_KEYS),
      label: z.string(),
      percent: z.number().nullable(),
      missing: z.number(),
      knownDays: z.number(),
      tip: z.string().nullable(),
    }),
  ),
});
export type Insights = z.infer<typeof InsightsSchema>;
