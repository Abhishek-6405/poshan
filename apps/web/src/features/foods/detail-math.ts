/**
 * Pure math for the food detail sheet. Self-contained so the node --test
 * file can run it without a bundler.
 */

const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;

export type MacroShares = { protein: number; carbs: number; fat: number };

/**
 * Percent of calories from each macro (4/4/9 kcal per gram), from the sum of
 * the three macro-calories. Largest-remainder rounding keeps the total at
 * exactly 100. All zeros when the sum is zero or inputs are invalid.
 */
export function macroCalorieShares(
  proteinG: number,
  carbsG: number,
  fatG: number,
): MacroShares {
  const kcal = {
    protein: Math.max(0, proteinG) * KCAL_PER_G.protein,
    carbs: Math.max(0, carbsG) * KCAL_PER_G.carbs,
    fat: Math.max(0, fatG) * KCAL_PER_G.fat,
  };
  const total = kcal.protein + kcal.carbs + kcal.fat;
  if (!Number.isFinite(total) || total <= 0)
    return { protein: 0, carbs: 0, fat: 0 };
  const keys = ["protein", "carbs", "fat"] as const;
  const raw = keys.map((key) => (kcal[key] / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  const byRemainder = keys
    .map((_, index) => ({ index, remainder: raw[index] - floors[index] }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const entry of byRemainder) {
    if (left <= 0) break;
    floors[entry.index] += 1;
    left -= 1;
  }
  return { protein: floors[0], carbs: floors[1], fat: floors[2] };
}

export type TargetImpact = {
  /** Real percent, uncapped, for the text. */
  percent: number;
  /** 0-100, for the ring fill. */
  capped: number;
} | null;

export type TargetImpacts = {
  calories: TargetImpact;
  protein: TargetImpact;
  carbs: TargetImpact;
  fat: TargetImpact;
};

/** Percent of each daily target this portion uses; null without a target. */
export function impactOnTargets(
  portion: { energyKcal: number; proteinG: number; carbsG: number; fatG: number },
  target:
    | { caloriesKcal: number; proteinG: number; carbsG: number; fatG: number }
    | null
    | undefined,
): TargetImpacts {
  const impact = (value: number, goal: number | undefined): TargetImpact => {
    if (!goal || goal <= 0 || !Number.isFinite(goal)) return null;
    const percent = Math.round((value / goal) * 100);
    return { percent, capped: Math.max(0, Math.min(100, percent)) };
  };
  return {
    calories: impact(portion.energyKcal, target?.caloriesKcal),
    protein: impact(portion.proteinG, target?.proteinG),
    carbs: impact(portion.carbsG, target?.carbsG),
    fat: impact(portion.fatG, target?.fatG),
  };
}

/** Grams rounding used for display: 1 decimal below 10, whole from 10 up. */
function roundG(value: number): number {
  return value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
}

export type CarbBreakdown = {
  carbsG: number;
  fiberG: number | null;
  sugarG: number | null;
  /** Carbs minus fibre, never below zero; only when fibre exists. */
  netCarbsG: number | null;
};

/**
 * Fibre, sugar and net carbs scaled to the portion. Null when the food has
 * neither fibre nor sugar data, so the section can be hidden entirely.
 */
export function carbBreakdown(
  per100g: {
    carbsG: number;
    fiberG?: number | null;
    sugarG?: number | null;
  },
  grams: number,
): CarbBreakdown | null {
  const hasFiber = per100g.fiberG !== null && per100g.fiberG !== undefined;
  const hasSugar = per100g.sugarG !== null && per100g.sugarG !== undefined;
  if ((!hasFiber && !hasSugar) || !(grams > 0)) return null;
  const scale = grams / 100;
  const carbsG = per100g.carbsG * scale;
  const fiberG = hasFiber ? per100g.fiberG! * scale : null;
  return {
    carbsG: roundG(carbsG),
    fiberG: fiberG === null ? null : roundG(fiberG),
    sugarG: hasSugar ? roundG(per100g.sugarG! * scale) : null,
    netCarbsG: fiberG === null ? null : roundG(Math.max(0, carbsG - fiberG)),
  };
}

export const PORTION_INPUT_MAX = 100000;

/**
 * Parses the amount field. Accepts decimals with a dot or a single comma,
 * trims spaces, and returns null for empty, negative, zero, NaN or absurd
 * (> 100000) values.
 */
export function parsePortionInput(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const normalized =
    trimmed.includes(",") && !trimmed.includes(".") && trimmed.split(",").length === 2
      ? trimmed.replace(",", ".")
      : trimmed;
  if (!/^\d*\.?\d+$|^\d+\.?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0 || value > PORTION_INPUT_MAX)
    return null;
  return value;
}
