/**
 * Starting calorie & macro targets (formula-based).
 * The weekly data-driven adjustment arrives with the Smart Metabolism Engine module.
 */

import { KCAL_PER_KG, type GoalType, type Sex } from "./constants";
import type { ActivityLevel } from "./profile";
import {
  FAT_CALORIE_SHARE,
  MIN_FAT_G_PER_KG,
  PROTEIN_G_PER_KG,
  RECOMPOSITION_DEFICIT_KCAL,
  applyCalorieFloor,
  clampWeeklyRatePct,
} from "./safety";

/** Standard activity multipliers applied to BMR. */
export const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  ACTIVE: 1.725,
  VERY_ACTIVE: 1.9,
};

export type BmrInput = {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
};

/**
 * Mifflin-St Jeor BMR (kcal/day).
 * OTHER / PREFER_NOT_TO_SAY use the male constant, matching their 1,500 kcal floor (docs/PLAN.md §5B).
 */
export function mifflinStJeorBmr({ weightKg, heightCm, ageYears, sex }: BmrInput): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return sex === "FEMALE" ? base - 161 : base + 5;
}

/** Starting TDEE = BMR x activity multiplier. */
export function estimateStartingTdee(bmr: number, activityLevel: ActivityLevel): number {
  return bmr * ACTIVITY_MULTIPLIER[activityLevel];
}

export type CalorieTargetInput = {
  tdeeKcal: number;
  goal: GoalType;
  weightKg: number;
  sex: Sex;
  doctorSupervised: boolean;
  weeklyRatePct?: number | null;
};

export type CalorieTargetResult = {
  caloriesKcal: number;
  /** Effective weekly rate (% body weight) after safety clamping; 0 for maintenance/recomp. */
  weeklyRatePct: number;
  floorApplied: boolean;
};

/** Daily calorie target for the goal, with the rate cap and calorie floor applied. */
export function calculateCalorieTarget(input: CalorieTargetInput): CalorieTargetResult {
  const { tdeeKcal, goal, weightKg, sex, doctorSupervised } = input;
  let raw = tdeeKcal;
  let weeklyRatePct = 0;

  if (goal === "FAT_LOSS" || goal === "MUSCLE_GAIN") {
    weeklyRatePct = clampWeeklyRatePct(goal, input.weeklyRatePct);
    const dailyDelta = (weightKg * (weeklyRatePct / 100) * KCAL_PER_KG) / 7;
    raw = goal === "FAT_LOSS" ? tdeeKcal - dailyDelta : tdeeKcal + dailyDelta;
  } else if (goal === "RECOMPOSITION") {
    raw = tdeeKcal - RECOMPOSITION_DEFICIT_KCAL;
  }

  const floored = applyCalorieFloor(Math.round(raw / 10) * 10, sex, doctorSupervised);
  return { caloriesKcal: floored.caloriesKcal, weeklyRatePct, floorApplied: floored.floorApplied };
}

export type MacroSplit = {
  proteinG: number;
  fatG: number;
  carbsG: number;
};

/** Protein by goal (g/kg), fat >= 0.6 g/kg (or 25% of kcal if higher), carbs get the rest. */
export function calculateMacroSplit(
  caloriesKcal: number,
  weightKg: number,
  goal: GoalType,
): MacroSplit {
  const proteinG = Math.round(weightKg * PROTEIN_G_PER_KG[goal]);
  const minFatG = weightKg * MIN_FAT_G_PER_KG;
  let fatG = Math.max(minFatG, (caloriesKcal * FAT_CALORIE_SHARE) / 9);

  let carbKcal = caloriesKcal - proteinG * 4 - fatG * 9;
  if (carbKcal < 0) {
    // Very low calorie budget: drop fat back to its minimum before touching protein.
    fatG = minFatG;
    carbKcal = caloriesKcal - proteinG * 4 - fatG * 9;
  }

  return {
    proteinG,
    fatG: Math.round(fatG),
    carbsG: Math.max(0, Math.round(carbKcal / 4)),
  };
}

export type InitialTargetsInput = {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: Sex;
  activityLevel: ActivityLevel;
  goal: GoalType;
  doctorSupervised: boolean;
  weeklyRatePct?: number | null;
};

export type InitialTargets = MacroSplit & {
  bmrKcal: number;
  tdeeKcal: number;
  caloriesKcal: number;
  weeklyRatePct: number;
  floorApplied: boolean;
  explanation: string;
};

/** Full first-plan calculation used by onboarding and new goals. */
export function buildInitialTargets(input: InitialTargetsInput): InitialTargets {
  const bmrKcal = Math.round(mifflinStJeorBmr(input));
  const tdeeKcal = Math.round(estimateStartingTdee(bmrKcal, input.activityLevel));
  const calories = calculateCalorieTarget({
    tdeeKcal,
    goal: input.goal,
    weightKg: input.weightKg,
    sex: input.sex,
    doctorSupervised: input.doctorSupervised,
    weeklyRatePct: input.weeklyRatePct,
  });
  const macros = calculateMacroSplit(calories.caloriesKcal, input.weightKg, input.goal);

  let explanation = `Your body likely uses about ${tdeeKcal.toLocaleString("en-IN")} kcal a day, so we set your starting target to ${calories.caloriesKcal.toLocaleString("en-IN")} kcal.`;
  if (calories.floorApplied) {
    explanation += " We kept it at a safe minimum so you stay well fuelled.";
  }
  explanation += " It will adjust gently as we learn from your logs.";

  return {
    bmrKcal,
    tdeeKcal,
    ...calories,
    ...macros,
    explanation,
  };
}

/** Monday 00:00 UTC of the week containing `now`; used as MacroTarget.weekStartDate. */
export function getWeekStartDate(now: Date = new Date()): Date {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date;
}
