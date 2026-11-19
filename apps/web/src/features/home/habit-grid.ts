/**
 * Pure helpers for the Home habit dot grids. Self-contained so the
 * node --test file can run them without a bundler.
 */

/** Local calendar date of an instant in a timezone (en-CA gives YYYY-MM-DD). */
function localDate(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** The last n local dates ending today, oldest first. */
export function lastNDates(
  todayIso: string,
  timezone: string,
  n: number,
): string[] {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
    ? todayIso
    : localDate(todayIso, timezone);
  return Array.from({ length: n }, (_, index) => {
    const value = new Date(`${today}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() - (n - 1 - index));
    return value.toISOString().slice(0, 10);
  });
}

/** A date is done when any weight log exists for it. */
export function buildWeighInGrid(
  logs: readonly { localDate: string }[],
  dates: readonly string[],
): boolean[] {
  const logged = new Set(logs.map((log) => log.localDate));
  return dates.map((date) => logged.has(date));
}

type FoodMeal = {
  localDate: string;
  isBackfilled?: boolean;
  items: readonly unknown[];
};

/**
 * A date is done when it has at least one real (not back-filled) meal with
 * items. A day with only back-filled meals stays empty, matching the streak.
 * Meals without the flag count as real.
 */
export function buildFoodGrid(
  meals: readonly FoodMeal[],
  dates: readonly string[],
): boolean[] {
  const done = new Set(
    meals
      .filter((meal) => meal.items.length > 0 && meal.isBackfilled !== true)
      .map((meal) => meal.localDate),
  );
  return dates.map((date) => done.has(date));
}

/** Done days among the last 7 entries of the grid. */
export function thisWeekCount(grid: readonly boolean[]): number {
  return grid.slice(-7).filter(Boolean).length;
}
