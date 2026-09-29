/**
 * Home dashboard payload.
 */

import { z } from "zod";
import { CompanionViewSchema, StreakSummarySchema } from "./engagement";
import { DaySummarySchema, MealTypeSchema } from "./meals";
import { WeeklySummarySchema } from "./metabolism";
import { TrendPointSchema } from "./weight";

export const DashboardTodaySchema = z.object({
  day: DaySummarySchema,
  streak: StreakSummarySchema,
  companion: CompanionViewSchema,
  weekly: WeeklySummarySchema.nullable(),
  /** Kind support message when recent intake has been far below safe levels. */
  care: z.object({ message: z.string() }).nullable(),
  trend: z.array(TrendPointSchema),
  latestTrendKg: z.number().nullable(),
  /** For gentle mode: habit progress without numbers. */
  habits: z.object({
    mealTypesLogged: z.array(MealTypeSchema),
    proteinHit: z.boolean(),
    weighedInThisWeek: z.boolean(),
  }),
});
export type DashboardToday = z.infer<typeof DashboardTodaySchema>;
