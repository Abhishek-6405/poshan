/**
 * Safety & wellbeing limits (PROJECT_SPEC.md Section 5).
 * Web and API both import these, so the rules can never drift apart.
 */

import { CALORIE_FLOOR, type GoalType, type Sex } from "./constants";

/** Users younger than this cannot choose a fat-loss goal. */
export const MIN_AGE_FOR_FAT_LOSS = 18 as const;

/** Oldest age we accept for a date of birth (catches typos like 1826). */
export const MAX_AGE_YEARS = 120 as const;

/** Weight-loss pace as % of body weight per week. MAX is the hard safety cap. */
export const WEIGHT_LOSS_RATE_PCT = {
  MIN: 0.25,
  DEFAULT: 0.5,
  MAX: 1.0,
} as const;

/** Weight-gain pace as % of body weight per week (lean gain, not a safety floor). */
export const WEIGHT_GAIN_RATE_PCT = {
  MIN: 0.1,
  DEFAULT: 0.25,
  MAX: 0.5,
} as const;

/** Protein target per kg body weight, by goal (within the 1.6–2.2 g/kg range). */
export const PROTEIN_G_PER_KG: Record<GoalType, number> = {
  MAINTENANCE: 1.6,
  MUSCLE_GAIN: 1.8,
  FAT_LOSS: 2.0,
  RECOMPOSITION: 2.2,
};

/** Fat never goes below this many grams per kg body weight. */
export const MIN_FAT_G_PER_KG = 0.6 as const;

/** Preferred share of calories from fat, used when it is above the minimum. */
export const FAT_CALORIE_SHARE = 0.25 as const;

/** Small daily deficit for recomposition (kcal). */
export const RECOMPOSITION_DEFICIT_KCAL = 200 as const;

/** Parses "YYYY-MM-DD" (or a Date) into a UTC-midnight Date. Returns null if invalid. */
export function parseDateOfBirth(value: string | Date): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Rejects impossible dates like 2001-02-30 that JS would roll over.
  return date.toISOString().slice(0, 10) === value ? date : null;
}

/** Whole years between date of birth and `now` (UTC). */
export function ageFromDateOfBirth(
  dateOfBirth: string | Date,
  now: Date = new Date(),
): number {
  const dob = parseDateOfBirth(dateOfBirth);
  if (!dob) {
    throw new Error("Invalid date of birth");
  }
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

export type GoalCheckResult =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * Checks whether a user may pick this goal.
 * Date of birth is required for every goal (needed for the under-18 check).
 */
export function checkGoalAllowed(
  goal: GoalType,
  dateOfBirth: string | Date | null | undefined,
  now: Date = new Date(),
): GoalCheckResult {
  if (!dateOfBirth || !parseDateOfBirth(dateOfBirth)) {
    return { ok: false, reason: "Please add your date of birth before choosing a goal." };
  }
  const age = ageFromDateOfBirth(dateOfBirth, now);
  if (goal === "FAT_LOSS" && age < MIN_AGE_FOR_FAT_LOSS) {
    return {
      ok: false,
      reason:
        "Fat loss goals are for adults (18+). Let's focus on healthy habits and maintenance instead.",
    };
  }
  return { ok: true };
}

/** Keeps the weekly rate inside the safe range for the goal. */
export function clampWeeklyRatePct(goal: GoalType, requested?: number | null): number {
  const limits = goal === "MUSCLE_GAIN" ? WEIGHT_GAIN_RATE_PCT : WEIGHT_LOSS_RATE_PCT;
  const value = requested ?? limits.DEFAULT;
  return Math.min(limits.MAX, Math.max(limits.MIN, value));
}

/** Raises calories to the safe floor unless the user is doctor-supervised. */
export function applyCalorieFloor(
  caloriesKcal: number,
  sex: Sex,
  doctorSupervised: boolean,
): { caloriesKcal: number; floorApplied: boolean } {
  if (doctorSupervised) {
    return { caloriesKcal, floorApplied: false };
  }
  const floor = CALORIE_FLOOR[sex];
  return caloriesKcal < floor
    ? { caloriesKcal: floor, floorApplied: true }
    : { caloriesKcal, floorApplied: false };
}
