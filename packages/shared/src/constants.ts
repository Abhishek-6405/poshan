/**
 * Shared constants and safety helpers for Poshan.
 */

import { z } from "zod";

/** App display name */
export const APP_NAME = "Poshan" as const;

/** Safe daily calorie floors (kcal). OTHER / PREFER_NOT_TO_SAY use the higher floor. */
export const CALORIE_FLOOR = {
  FEMALE: 1200,
  MALE: 1500,
  OTHER: 1500,
  PREFER_NOT_TO_SAY: 1500,
} as const;

/** Trend-weight EMA smoothing factor */
export const TREND_WEIGHT_ALPHA = 0.1 as const;

/** kcal per kg body fat (energy balance approximation) */
export const KCAL_PER_KG = 7700 as const;

export const SexSchema = z.enum([
  "MALE",
  "FEMALE",
  "OTHER",
  "PREFER_NOT_TO_SAY",
]);
export type Sex = z.infer<typeof SexSchema>;

export const GoalTypeSchema = z.enum([
  "FAT_LOSS",
  "MUSCLE_GAIN",
  "MAINTENANCE",
  "RECOMPOSITION",
]);
export type GoalType = z.infer<typeof GoalTypeSchema>;

export const LanguageSchema = z.enum(["EN", "HI", "MR"]);
export type Language = z.infer<typeof LanguageSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  version: z.string(),
  app: z.literal(APP_NAME),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/**
 * Returns the minimum safe daily calories for a given sex.
 * Doctor-supervised overrides are handled by callers.
 */
export function getCalorieFloor(sex: Sex): number {
  return CALORIE_FLOOR[sex];
}
