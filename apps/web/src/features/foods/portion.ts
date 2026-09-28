import {
  BASE_UNITS,
  calculatePortionNutrition,
  type FoodSummary,
  type ServingUnit,
} from '@poshan/shared'

/** 1 of a household unit, or 100 of g/ml. */
export function defaultQuantityFor(unit: Pick<ServingUnit, 'name'>): number {
  return BASE_UNITS.has(unit.name) ? 100 : 1
}

/** Calories for the food's default portion, or null if it has no nutrients. */
export function defaultPortionKcal(food: FoodSummary): number | null {
  if (!food.nutrientsPer100g || !food.defaultUnit) return null
  return calculatePortionNutrition(
    food.nutrientsPer100g,
    defaultQuantityFor(food.defaultUnit),
    food.defaultUnit.gramsPerUnit,
  ).display.energyKcal
}
