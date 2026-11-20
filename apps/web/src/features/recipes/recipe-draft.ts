/**
 * Builds a recipe draft from selected diary meals. Pure, so the node --test
 * file can run it without a bundler.
 */

/** CreateRecipeRequestSchema in packages/shared/src/recipes.ts caps at 50. */
export const MAX_RECIPE_INGREDIENTS = 50;

export type DraftIngredient = {
  foodId: string;
  quantity: number;
  unitName: string;
};

export type RecipeDraft = {
  ingredients: DraftIngredient[];
  /** Items without a linked food (quick add or logged recipes). */
  skipped: number;
  /** Usable items dropped because the recipe ingredient limit was reached. */
  truncated: number;
  suggestedName: string;
  servings: number;
};

type DraftMeal = {
  items: readonly {
    foodId: string | null;
    quantity: number;
    unitName: string;
  }[];
};

/**
 * Only items with a foodId become ingredients; lines are kept exactly as
 * logged (no merging). The caller supplies nameOf to label the first meal
 * (for example "Lunch · 16 Nov") for the suggested name.
 */
export function mealsToRecipeDraft<M extends DraftMeal>(
  meals: readonly M[],
  nameOf: (meal: M) => string,
): RecipeDraft {
  const ingredients: DraftIngredient[] = [];
  let skipped = 0;
  let truncated = 0;
  for (const meal of meals) {
    for (const item of meal.items) {
      if (!item.foodId) {
        skipped += 1;
        continue;
      }
      if (ingredients.length >= MAX_RECIPE_INGREDIENTS) {
        truncated += 1;
        continue;
      }
      ingredients.push({
        foodId: item.foodId,
        quantity: item.quantity,
        unitName: item.unitName,
      });
    }
  }
  return {
    ingredients,
    skipped,
    truncated,
    suggestedName: meals.length > 0 ? nameOf(meals[0]) : "",
    servings: 1,
  };
}

/** Rejects after ms so a hung lookup can never block a loading state. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Timed out")),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (reason: unknown) => {
        clearTimeout(timer);
        reject(reason instanceof Error ? reason : new Error(String(reason)));
      },
    );
  });
}
