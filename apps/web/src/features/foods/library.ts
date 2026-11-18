/**
 * Pure helpers for the Library tab and the Quick Add estimate. Self-contained
 * so the node --test file can run them without a bundler.
 */

export type LibraryEntryType = "favorite" | "custom" | "recipe";

export type LibraryEntry<F, R> = {
  key: string;
  type: LibraryEntryType;
  name: string;
  /** Favourite star also shown on custom foods that are starred. */
  isFavorite: boolean;
  food: F | null;
  recipe: R | null;
};

type FoodLike = { id: string; isFavorite?: boolean };
type RecipeLike = { id: string; name: string };

/**
 * One list from favourites, My Foods and recipes. A food that is both a
 * favourite and a My Food appears once as "custom", still marked favourite.
 */
export function mergeLibrary<F extends FoodLike, R extends RecipeLike>(
  favorites: readonly F[],
  myFoods: readonly F[],
  recipes: readonly R[],
  nameOf: (food: F) => string,
): LibraryEntry<F, R>[] {
  const entries: LibraryEntry<F, R>[] = [];
  const customIds = new Set(myFoods.map((food) => food.id));
  const favoriteIds = new Set(favorites.map((food) => food.id));
  for (const food of myFoods) {
    entries.push({
      key: `food:${food.id}`,
      type: "custom",
      name: nameOf(food),
      isFavorite: favoriteIds.has(food.id) || Boolean(food.isFavorite),
      food,
      recipe: null,
    });
  }
  for (const food of favorites) {
    if (customIds.has(food.id)) continue;
    entries.push({
      key: `food:${food.id}`,
      type: "favorite",
      name: nameOf(food),
      isFavorite: true,
      food,
      recipe: null,
    });
  }
  for (const recipe of recipes) {
    entries.push({
      key: `recipe:${recipe.id}`,
      type: "recipe",
      name: recipe.name,
      isFavorite: false,
      food: null,
      recipe,
    });
  }
  return entries;
}

/** Alphabetical by name, accent/case-insensitive, stable for equal names. */
export function sortLibrary<T extends { name: string }>(entries: readonly T[]): T[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        a.entry.name.localeCompare(b.entry.name, undefined, {
          sensitivity: "base",
        }) || a.index - b.index,
    )
    .map(({ entry }) => entry);
}

/** Case-insensitive token match on the name; empty query returns all. */
export function filterLibrary<T extends { name: string }>(
  entries: readonly T[],
  query: string,
): T[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...entries];
  return entries.filter((entry) => {
    const name = entry.name.toLowerCase();
    return tokens.every((token) => name.includes(token));
  });
}

/**
 * kcal from macros (4/4/9 per gram), whole number. Null when every macro is
 * empty or invalid; negative and NaN values count as invalid and are ignored.
 */
export function quickAddEstimate(
  proteinG: number | null | undefined,
  carbsG: number | null | undefined,
  fatG: number | null | undefined,
): number | null {
  const valid = (value: number | null | undefined): number | null =>
    typeof value === "number" && Number.isFinite(value) && value >= 0
      ? value
      : null;
  const protein = valid(proteinG);
  const carbs = valid(carbsG);
  const fat = valid(fatG);
  if (protein === null && carbs === null && fat === null) return null;
  return Math.round(
    (protein ?? 0) * 4 + (carbs ?? 0) * 4 + (fat ?? 0) * 9,
  );
}
