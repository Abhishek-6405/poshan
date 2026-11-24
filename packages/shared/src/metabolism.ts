/**
 * Smart Metabolism Engine: learns real energy needs from food logs and the
 * weight trend, then sets gentle, safe weekly targets. Pure functions only.
 */

import { z } from "zod";
import { CALORIE_FLOOR, KCAL_PER_KG, type GoalType, type Sex } from "./constants";
import { daysBetween } from "./dates";
import { MacroTargetSchema } from "./profile";
import {
  MIN_AGE_FOR_FAT_LOSS,
  WEIGHT_LOSS_RATE_PCT,
  applyCalorieFloor,
} from "./safety";
import { calculateCalorieTarget, calculateMacroSplit, type MacroSplit } from "./targets";
import type { TrendPoint } from "./weight";

export const METABOLISM = {
  /** Look back this many days (ending the day before the new week). */
  WINDOW_DAYS: 28,
  /** Weigh-ins must be at least this many days apart inside the window. */
  MIN_WEIGH_IN_SPAN_DAYS: 14,
  MIN_WEIGH_INS: 2,
  MIN_FOOD_DAYS: 7,
  /** Food days at which the data estimate gets full weight. */
  FULL_CONFIDENCE_FOOD_DAYS: 14,
  MAX_WEEKLY_CHANGE_KCAL: 150,
  /** Data estimates outside this range are treated as unreliable logs. */
  PLAUSIBLE_TDEE_MIN: 800,
  PLAUSIBLE_TDEE_MAX: 6000,
  CARE_MIN_DAYS: 7,
  CARE_LOOKBACK_DAYS: 14,
  /** "Far below the floor" = average intake under this share of the calorie floor. */
  CARE_INTAKE_FRACTION: 0.8,
} as const;

export const CARE_MESSAGE =
  "It looks like you've been eating quite a bit less than your body needs lately. Regular, balanced meals help you feel your best. If eating feels difficult right now, please consider talking to a doctor or someone you trust.";

export type DailyIntake = {
  date: string;
  kcal: number;
  /** User marked the day as "I forgot to log something". */
  incomplete?: boolean;
};

/** Days with food logged and not marked incomplete. Unlogged days are simply absent, never 0 kcal. */
export function usableIntakeDays(intake: DailyIntake[], from: string, to: string): DailyIntake[] {
  return intake.filter((d) => d.date >= from && d.date <= to && d.kcal > 0 && !d.incomplete);
}

export type DataTdeeReason =
  | "OK"
  | "NOT_ENOUGH_WEIGH_INS"
  | "NOT_ENOUGH_FOOD_DAYS"
  | "IMPLAUSIBLE";

export type DataTdeeResult = {
  dataTdee: number | null;
  /** Usable food days inside the measured span (or the whole window if weights were missing). */
  foodDays: number;
  avgIntakeKcal: number | null;
  trendDeltaKg: number | null;
  spanDays: number;
  reason: DataTdeeReason;
};

/**
 * dataTdee = average daily kcal eaten - (trend weight change kg x 7700) / days,
 * measured between the first and last weigh-in inside the window.
 */
export function computeDataTdee(args: {
  intake: DailyIntake[];
  trend: TrendPoint[];
  windowStart: string;
  windowEnd: string;
}): DataTdeeResult {
  const { intake, trend, windowStart, windowEnd } = args;
  const weighIns = trend.filter(
    (p) => p.weightKg !== null && p.date >= windowStart && p.date <= windowEnd,
  );
  const first = weighIns[0];
  const last = weighIns[weighIns.length - 1];
  const spanDays = first && last ? daysBetween(first.date, last.date) : 0;

  if (!first || !last || weighIns.length < METABOLISM.MIN_WEIGH_INS || spanDays < METABOLISM.MIN_WEIGH_IN_SPAN_DAYS) {
    return {
      dataTdee: null,
      foodDays: usableIntakeDays(intake, windowStart, windowEnd).length,
      avgIntakeKcal: null,
      trendDeltaKg: null,
      spanDays,
      reason: "NOT_ENOUGH_WEIGH_INS",
    };
  }

  const days = usableIntakeDays(intake, first.date, last.date);
  const avgIntakeKcal = days.length ? days.reduce((s, d) => s + d.kcal, 0) / days.length : null;
  const trendDeltaKg = last.trendKg - first.trendKg;
  if (days.length < METABOLISM.MIN_FOOD_DAYS || avgIntakeKcal === null) {
    return { dataTdee: null, foodDays: days.length, avgIntakeKcal, trendDeltaKg, spanDays, reason: "NOT_ENOUGH_FOOD_DAYS" };
  }

  const dataTdee = avgIntakeKcal - (trendDeltaKg * KCAL_PER_KG) / spanDays;
  if (dataTdee < METABOLISM.PLAUSIBLE_TDEE_MIN || dataTdee > METABOLISM.PLAUSIBLE_TDEE_MAX) {
    return { dataTdee: null, foodDays: days.length, avgIntakeKcal, trendDeltaKg, spanDays, reason: "IMPLAUSIBLE" };
  }
  return { dataTdee, foodDays: days.length, avgIntakeKcal, trendDeltaKg, spanDays, reason: "OK" };
}

/** confidence = clamp(foodDays / 14, 0, 1); blended = (1 - c) x formula + c x data. */
export function blendTdee(
  formulaTdee: number,
  data: Pick<DataTdeeResult, "dataTdee" | "foodDays">,
): { blendedTdee: number; confidence: number } {
  if (data.dataTdee === null) return { blendedTdee: formulaTdee, confidence: 0 };
  const confidence = Math.min(1, Math.max(0, data.foodDays / METABOLISM.FULL_CONFIDENCE_FOOD_DAYS));
  return {
    blendedTdee: (1 - confidence) * formulaTdee + confidence * data.dataTdee,
    confidence,
  };
}

/**
 * Care rule: 7+ usable days in the last 14 averaging far below the calorie floor.
 * Targets are then never lowered, and the app shows a kind support message.
 */
export function needsCare(intake: DailyIntake[], sex: Sex, windowEnd: string): boolean {
  const from = new Date(`${windowEnd}T00:00:00.000Z`);
  from.setUTCDate(from.getUTCDate() - (METABOLISM.CARE_LOOKBACK_DAYS - 1));
  const days = usableIntakeDays(intake, from.toISOString().slice(0, 10), windowEnd);
  if (days.length < METABOLISM.CARE_MIN_DAYS) return false;
  const avg = days.reduce((s, d) => s + d.kcal, 0) / days.length;
  return avg < CALORIE_FLOOR[sex] * METABOLISM.CARE_INTAKE_FRACTION;
}

export type WeeklyTargetsInput = {
  blendedTdee: number;
  goal: GoalType;
  weightKg: number;
  sex: Sex;
  ageYears: number;
  doctorSupervised: boolean;
  weeklyRatePct?: number | null;
  previousCaloriesKcal: number | null;
  care: boolean;
};

export type WeeklyTargetsResult = MacroSplit & {
  caloriesKcal: number;
  goalUsed: GoalType;
  changeLimited: boolean;
  rateCapped: boolean;
  careHeld: boolean;
  floorApplied: boolean;
};

/**
 * Next week's targets. Order of rules: goal target -> gentle weekly change ->
 * safe loss-rate cap -> care (never lower) -> calorie floor (unless doctor-supervised).
 */
export function computeWeeklyTargets(input: WeeklyTargetsInput): WeeklyTargetsResult {
  const goalUsed: GoalType =
    input.goal === "FAT_LOSS" && input.ageYears < MIN_AGE_FOR_FAT_LOSS ? "MAINTENANCE" : input.goal;

  let kcal = calculateCalorieTarget({
    tdeeKcal: input.blendedTdee,
    goal: goalUsed,
    weightKg: input.weightKg,
    sex: input.sex,
    doctorSupervised: true, // floor is applied last, below
    weeklyRatePct: input.weeklyRatePct,
  }).caloriesKcal;

  let changeLimited = false;
  if (input.previousCaloriesKcal !== null) {
    const lo = input.previousCaloriesKcal - METABOLISM.MAX_WEEKLY_CHANGE_KCAL;
    const hi = input.previousCaloriesKcal + METABOLISM.MAX_WEEKLY_CHANGE_KCAL;
    if (kcal < lo || kcal > hi) {
      kcal = Math.min(hi, Math.max(lo, kcal));
      changeLimited = true;
    }
  }

  const maxDailyDeficit = (input.weightKg * (WEIGHT_LOSS_RATE_PCT.MAX / 100) * KCAL_PER_KG) / 7;
  const deficitBound = input.blendedTdee - maxDailyDeficit;
  let rateCapped = false;
  if (kcal < deficitBound) {
    kcal = deficitBound;
    rateCapped = true;
  }

  let careHeld = false;
  if (input.care && input.previousCaloriesKcal !== null && kcal < input.previousCaloriesKcal) {
    kcal = input.previousCaloriesKcal;
    careHeld = true;
  }

  const floored = applyCalorieFloor(kcal, input.sex, input.doctorSupervised);
  const bound = input.doctorSupervised ? deficitBound : Math.max(deficitBound, CALORIE_FLOOR[input.sex]);
  const nearest = Math.round(floored.caloriesKcal / 10) * 10;
  const caloriesKcal = nearest < bound ? Math.ceil(bound / 10) * 10 : nearest;
  return {
    caloriesKcal,
    ...calculateMacroSplit(caloriesKcal, input.weightKg, goalUsed),
    goalUsed,
    changeLimited,
    rateCapped,
    careHeld,
    floorApplied: floored.floorApplied,
  };
}

const kcalText = (n: number) => `${Math.round(n).toLocaleString("en-IN")} kcal`;

/** Plain-language "why" for the weekly target. */
export function explainWeeklyTargets(args: {
  formulaTdee: number;
  blendedTdee: number;
  confidence: number;
  data: DataTdeeResult;
  result: WeeklyTargetsResult;
  previousCaloriesKcal: number | null;
}): string {
  const { data, result } = args;
  const parts: string[] = [];

  if (data.reason === "OK") {
    parts.push(
      `Your body burned about ${kcalText(args.blendedTdee)} a day, based on ${data.foodDays} logged days and your weight trend.`,
    );
    if (args.confidence < 1) parts.push("We blended this with your profile estimate while we learn more about you.");
  } else if (data.reason === "NOT_ENOUGH_FOOD_DAYS") {
    parts.push(
      `We need at least ${METABOLISM.MIN_FOOD_DAYS} fully logged days to learn from your data (you have ${data.foodDays}), so we estimated about ${kcalText(args.formulaTdee)} a day from your profile.`,
    );
  } else if (data.reason === "NOT_ENOUGH_WEIGH_INS") {
    parts.push(
      `Weigh in a few times over two weeks so we can learn from your trend. For now we estimated about ${kcalText(args.formulaTdee)} a day from your profile.`,
    );
  } else {
    parts.push(
      `Your recent logs looked unusual, so we used your profile estimate of about ${kcalText(args.formulaTdee)} a day.`,
    );
  }

  if (args.previousCaloriesKcal !== null && result.caloriesKcal === args.previousCaloriesKcal) {
    parts.push(`Your target stays at ${kcalText(result.caloriesKcal)}.`);
  } else {
    parts.push(`Next week's target is ${kcalText(result.caloriesKcal)}.`);
  }
  if (result.changeLimited && args.previousCaloriesKcal !== null) {
    parts.push(`We moved it gently from ${kcalText(args.previousCaloriesKcal)} so changes stay small.`);
  }
  if (result.careHeld) parts.push("We kept your target steady instead of lowering it.");
  if (result.floorApplied) parts.push("We kept it at a safe minimum so you stay well fuelled.");
  return parts.join(" ");
}

// --- API shapes ---

export const TdeeEstimateSchema = z.object({
  weekStartDate: z.string(),
  formulaTdee: z.number(),
  dataTdee: z.number().nullable(),
  blendedTdee: z.number(),
  confidence: z.number(),
  avgDailyIntakeKcal: z.number().nullable(),
  trendWeightDeltaKg: z.number().nullable(),
  daysUsed: z.number().int(),
  explanation: z.string(),
});
export type TdeeEstimate = z.infer<typeof TdeeEstimateSchema>;

export const WeeklySummarySchema = z.object({
  estimate: TdeeEstimateSchema,
  target: MacroTargetSchema,
});
export type WeeklySummary = z.infer<typeof WeeklySummarySchema>;

export const MetabolismHistoryResponseSchema = z.object({
  estimates: z.array(TdeeEstimateSchema),
  targets: z.array(MacroTargetSchema),
});
export type MetabolismHistoryResponse = z.infer<typeof MetabolismHistoryResponseSchema>;

/** weekly is null until the profile, goal and a weigh-in exist. */
export const WeeklySummaryResponseSchema = z.object({ weekly: WeeklySummarySchema.nullable() });
export type WeeklySummaryResponse = z.infer<typeof WeeklySummaryResponseSchema>;
