/**
 * Portion-based nutrition math. Foods store nutrients per 100 g (or 100 ml).
 */

import { z } from "zod";

/** Display order for portion units in pickers. */
export const PORTION_UNITS = [
  "katori",
  "plate",
  "piece",
  "glass",
  "cup",
  "spoon",
  "handful",
  "serving",
  "pack",
  "g",
  "ml",
] as const;

/** Units measured directly in grams/ml, where a quantity of 100 is a sensible default. */
export const BASE_UNITS: ReadonlySet<string> = new Set(["g", "ml"]);

export type NutrientsPer100g = {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number | null;
  sugarG?: number | null;
  sodiumMg?: number | null;
};

export type NutrientAmounts = {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  sugarG: number | null;
  sodiumMg: number | null;
};

/** grams = quantity x gramsPerUnit (negative or non-finite input counts as 0). */
export function gramsForPortion(quantity: number, gramsPerUnit: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(gramsPerUnit)) return 0;
  return Math.max(0, quantity) * Math.max(0, gramsPerUnit);
}

function scale(valuePer100g: number, grams: number): number {
  return (valuePer100g * grams) / 100;
}

function scaleOptional(valuePer100g: number | null | undefined, grams: number): number | null {
  return valuePer100g === null || valuePer100g === undefined ? null : scale(valuePer100g, grams);
}

/** Each nutrient = per-100 g value x grams / 100 (unrounded). */
export function nutrientsForGrams(per100g: NutrientsPer100g, grams: number): NutrientAmounts {
  return {
    energyKcal: scale(per100g.energyKcal, grams),
    proteinG: scale(per100g.proteinG, grams),
    carbsG: scale(per100g.carbsG, grams),
    fatG: scale(per100g.fatG, grams),
    fiberG: scaleOptional(per100g.fiberG, grams),
    sugarG: scaleOptional(per100g.sugarG, grams),
    sodiumMg: scaleOptional(per100g.sodiumMg, grams),
  };
}

/** Grams: 1 decimal below 10, whole numbers from 10 up. */
export function roundGrams(value: number): number {
  return value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
}

/** Display rounding: kcal and mg are whole numbers; grams use roundGrams. */
export function roundNutrientsForDisplay(amounts: NutrientAmounts): NutrientAmounts {
  const optional = (v: number | null, round: (n: number) => number) => (v === null ? null : round(v));
  return {
    energyKcal: Math.round(amounts.energyKcal),
    proteinG: roundGrams(amounts.proteinG),
    carbsG: roundGrams(amounts.carbsG),
    fatG: roundGrams(amounts.fatG),
    fiberG: optional(amounts.fiberG, roundGrams),
    sugarG: optional(amounts.sugarG, roundGrams),
    sodiumMg: optional(amounts.sodiumMg, Math.round),
  };
}

export type PortionNutrition = {
  grams: number;
  /** Unrounded values, for totals that are summed later. */
  exact: NutrientAmounts;
  /** Rounded values for showing to the user. */
  display: NutrientAmounts;
};

/** Nutrition for `quantity` x a unit weighing `gramsPerUnit`. */
export function calculatePortionNutrition(
  per100g: NutrientsPer100g,
  quantity: number,
  gramsPerUnit: number,
): PortionNutrition {
  const grams = gramsForPortion(quantity, gramsPerUnit);
  const exact = nutrientsForGrams(per100g, grams);
  return { grams: roundGrams(grams), exact, display: roundNutrientsForDisplay(exact) };
}

/** Sort serving units in PORTION_UNITS order; unknown units go last, alphabetically. */
export function sortPortionUnits<T extends { name: string }>(units: T[]): T[] {
  const rank = (name: string) => {
    const i = (PORTION_UNITS as readonly string[]).indexOf(name);
    return i === -1 ? PORTION_UNITS.length : i;
  };
  return [...units].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
}

// --- Logged nutrition snapshots ---

/** What a logged item stores, so later food edits never change old logs. */
export const NutritionSnapshotSchema = z.object({
  grams: z.number(),
  energyKcal: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
});
export type NutritionSnapshot = z.infer<typeof NutritionSnapshotSchema>;

export const EMPTY_SNAPSHOT: NutritionSnapshot = {
  grams: 0,
  energyKcal: 0,
  proteinG: 0,
  carbsG: 0,
  fatG: 0,
};

/** Exact (unrounded) snapshot for a portion. */
export function snapshotForPortion(
  per100g: NutrientsPer100g,
  quantity: number,
  gramsPerUnit: number,
): NutritionSnapshot {
  const grams = gramsForPortion(quantity, gramsPerUnit);
  const n = nutrientsForGrams(per100g, grams);
  return { grams, energyKcal: n.energyKcal, proteinG: n.proteinG, carbsG: n.carbsG, fatG: n.fatG };
}

/** Multiplies every value, e.g. when a logged quantity changes from 2 to 3 (factor 1.5). */
export function scaleSnapshot(snapshot: NutritionSnapshot, factor: number): NutritionSnapshot {
  const f = Number.isFinite(factor) && factor > 0 ? factor : 0;
  return {
    grams: snapshot.grams * f,
    energyKcal: snapshot.energyKcal * f,
    proteinG: snapshot.proteinG * f,
    carbsG: snapshot.carbsG * f,
    fatG: snapshot.fatG * f,
  };
}

/** Adds snapshots exactly; round only when displaying. */
export function sumSnapshots(snapshots: NutritionSnapshot[]): NutritionSnapshot {
  return snapshots.reduce(
    (acc, s) => ({
      grams: acc.grams + s.grams,
      energyKcal: acc.energyKcal + s.energyKcal,
      proteinG: acc.proteinG + s.proteinG,
      carbsG: acc.carbsG + s.carbsG,
      fatG: acc.fatG + s.fatG,
    }),
    { ...EMPTY_SNAPSHOT },
  );
}

export function roundSnapshotForDisplay(snapshot: NutritionSnapshot): NutritionSnapshot {
  return {
    grams: roundGrams(snapshot.grams),
    energyKcal: Math.round(snapshot.energyKcal),
    proteinG: roundGrams(snapshot.proteinG),
    carbsG: roundGrams(snapshot.carbsG),
    fatG: roundGrams(snapshot.fatG),
  };
}

export const MacroAmountsSchema = z.object({
  caloriesKcal: z.number(),
  proteinG: z.number(),
  carbsG: z.number(),
  fatG: z.number(),
});
export type MacroAmounts = z.infer<typeof MacroAmountsSchema>;

/** Target minus eaten, rounded for display. Negative means over the target. */
export function remainingForDay(targets: MacroAmounts, eaten: NutritionSnapshot): MacroAmounts {
  return {
    caloriesKcal: Math.round(targets.caloriesKcal - eaten.energyKcal),
    proteinG: Math.round(targets.proteinG - eaten.proteinG),
    carbsG: Math.round(targets.carbsG - eaten.carbsG),
    fatG: Math.round(targets.fatG - eaten.fatG),
  };
}
