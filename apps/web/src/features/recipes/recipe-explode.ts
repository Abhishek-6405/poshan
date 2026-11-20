/**
 * Turns a recipe into separate food items for one createMeal call. Pure, so
 * the node --test file can run it without a bundler.
 */

/** createMeal accepts at most 30 items in one call. */
export const MAX_MEAL_ITEMS = 30;

/** Scaled quantities never collapse to zero. */
export const MIN_EXPLODE_QUANTITY = 0.01;

export type ExplodeIngredient = {
  id: string;
  foodId: string;
  quantity: number;
  unitName: string;
};

export type ExplodedItem = {
  foodId: string;
  quantity: number;
  unitName: string;
};

/**
 * Items to log when "Log ingredients separately" is on. Ingredient
 * quantities are for the whole recipe, so each is scaled by
 * servingsToLog / recipe.servings, rounded to 2 decimals, floored at a tiny
 * positive minimum. Excluded ingredients are skipped. tooMany is true when
 * more than 30 items would result.
 */
export function explodeRecipe(
  recipe: { servings: number; ingredients: readonly ExplodeIngredient[] },
  servingsToLog: number,
  excludedIngredientIds: ReadonlySet<string>,
): { items: ExplodedItem[]; tooMany: boolean } {
  if (
    !Number.isFinite(servingsToLog) ||
    servingsToLog <= 0 ||
    !Number.isFinite(recipe.servings) ||
    recipe.servings <= 0
  )
    return { items: [], tooMany: false };
  const factor = servingsToLog / recipe.servings;
  const items = recipe.ingredients
    .filter((ingredient) => !excludedIngredientIds.has(ingredient.id))
    .map((ingredient) => ({
      foodId: ingredient.foodId,
      quantity: Math.max(
        MIN_EXPLODE_QUANTITY,
        Math.round(ingredient.quantity * factor * 100) / 100,
      ),
      unitName: ingredient.unitName,
    }));
  return { items, tooMany: items.length > MAX_MEAL_ITEMS };
}
