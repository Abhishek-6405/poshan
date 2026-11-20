/**
 * "What fits my day?" suggestions for the Library tab. Pure, so the
 * node --test file can run it without a bundler.
 */

export type PortionMacros = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

type Per100g = {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

type SuggestFood = {
  nutrientsPer100g: Per100g | null;
  defaultUnit: { name: string; gramsPerUnit: number } | null;
};

type SuggestRecipe = {
  perServing: Per100g | null | undefined;
};

export type SuggestEntry = {
  name: string;
  food?: SuggestFood | null;
  recipe?: SuggestRecipe | null;
};

function finite(...values: (number | undefined)[]): boolean {
  return values.every((value) => typeof value === "number" && Number.isFinite(value));
}

/**
 * Macros of the entry's default portion (food) or one serving (recipe).
 * Null when the data is missing or invalid; never NaN.
 */
export function entryPortion(entry: SuggestEntry): PortionMacros | null {
  if (entry.food) {
    const per100g = entry.food.nutrientsPer100g;
    const unit = entry.food.defaultUnit;
    if (!per100g || !unit || !(unit.gramsPerUnit > 0)) return null;
    const quantity = unit.name === "g" || unit.name === "ml" ? 100 : 1;
    const scale = (quantity * unit.gramsPerUnit) / 100;
    const portion = {
      kcal: per100g.energyKcal * scale,
      proteinG: per100g.proteinG * scale,
      carbsG: per100g.carbsG * scale,
      fatG: per100g.fatG * scale,
    };
    return finite(portion.kcal, portion.proteinG, portion.carbsG, portion.fatG)
      ? portion
      : null;
  }
  if (entry.recipe) {
    const serving = entry.recipe.perServing;
    if (
      !serving ||
      !finite(serving.energyKcal, serving.proteinG, serving.carbsG, serving.fatG)
    )
      return null;
    return {
      kcal: serving.energyKcal,
      proteinG: serving.proteinG,
      carbsG: serving.carbsG,
      fatG: serving.fatG,
    };
  }
  return null;
}

export type SuggestMode = "fits" | "protein";

/** Entries in protein mode need at least this much protein per portion. */
export const MIN_PROTEIN_G = 5;

/**
 * Ranked suggestions for a calorie budget. "fits" keeps entries at or under
 * the budget, best use of the budget first. "protein" keeps the fitting
 * entries with at least 5 g protein, highest protein per 100 kcal first.
 * Ties break by name; order is stable; the input is never mutated.
 */
export function suggestForBudget<T extends SuggestEntry>(
  entries: readonly T[],
  options: {
    kcalBudget: number | null | undefined;
    /** Reserved for a later protein-budget refinement. */
    proteinRemainingG?: number | null;
    mode: SuggestMode;
    limit?: number;
  },
): T[] {
  const budget = options.kcalBudget;
  if (typeof budget !== "number" || !Number.isFinite(budget) || budget <= 0)
    return [];
  const limit = options.limit ?? 8;
  const scored = entries
    .map((entry, index) => ({ entry, index, portion: entryPortion(entry) }))
    .filter(
      (row): row is typeof row & { portion: PortionMacros } =>
        row.portion !== null && row.portion.kcal > 0,
    )
    .filter((row) => row.portion.kcal <= budget);
  const ranked =
    options.mode === "protein"
      ? scored
          .filter((row) => row.portion.proteinG >= MIN_PROTEIN_G)
          .sort(
            (a, b) =>
              (b.portion.proteinG / b.portion.kcal) -
                (a.portion.proteinG / a.portion.kcal) ||
              a.entry.name.localeCompare(b.entry.name) ||
              a.index - b.index,
          )
      : scored.sort(
          (a, b) =>
            (budget - a.portion.kcal) - (budget - b.portion.kcal) ||
            a.entry.name.localeCompare(b.entry.name) ||
            a.index - b.index,
        );
  return ranked.slice(0, limit).map((row) => row.entry);
}

/**
 * Parses the budget field: dot or single-comma decimals, trimmed; rejects
 * empty, negative, zero, NaN and values over 10000.
 */
export function parseBudgetInput(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const normalized =
    trimmed.includes(",") && !trimmed.includes(".") && trimmed.split(",").length === 2
      ? trimmed.replace(",", ".")
      : trimmed;
  if (!/^\d*\.?\d+$|^\d+\.?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0 || value > 10000) return null;
  return value;
}
