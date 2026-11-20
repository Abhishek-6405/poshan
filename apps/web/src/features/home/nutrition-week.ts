/**
 * Pure helpers for the Home weekly nutrition page. Self-contained so the
 * node --test file can run them without a bundler.
 */

export type DayMacros = {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

const ZERO: DayMacros = { energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** Local calendar date of an instant in a timezone (en-CA gives YYYY-MM-DD). */
function localDate(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** The last 7 local dates ending today, oldest first. */
export function weekDays(todayIso: string, timezone: string): string[] {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(todayIso)
    ? todayIso
    : localDate(todayIso, timezone);
  return Array.from({ length: 7 }, (_, index) => {
    const value = new Date(`${today}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() - (6 - index));
    return value.toISOString().slice(0, 10);
  });
}

type MealLike = {
  localDate: string;
  totals?: Partial<DayMacros> | null;
};

/** Calories and macros per date; dates without meals stay at zero. */
export function sumMealsByDate(
  meals: readonly MealLike[],
  dates: readonly string[],
): Record<string, DayMacros> {
  const byDate: Record<string, DayMacros> = {};
  for (const date of dates) byDate[date] = { ...ZERO };
  for (const meal of meals) {
    const bucket = byDate[meal.localDate];
    if (!bucket || !meal.totals) continue;
    const add = (value: number | undefined | null) =>
      typeof value === "number" && Number.isFinite(value) ? value : 0;
    bucket.energyKcal += add(meal.totals.energyKcal);
    bucket.proteinG += add(meal.totals.proteinG);
    bucket.carbsG += add(meal.totals.carbsG);
    bucket.fatG += add(meal.totals.fatG);
  }
  return byDate;
}

/** Sum across the week. */
export function weekTotals(byDate: Record<string, DayMacros>): DayMacros {
  return Object.values(byDate).reduce(
    (sum, day) => ({
      energyKcal: sum.energyKcal + day.energyKcal,
      proteinG: sum.proteinG + day.proteinG,
      carbsG: sum.carbsG + day.carbsG,
      fatG: sum.fatG + day.fatG,
    }),
    { ...ZERO },
  );
}

/** Averages over days that have anything logged; zeros when none do. */
export function weekAverages(byDate: Record<string, DayMacros>): DayMacros {
  const logged = Object.values(byDate).filter((day) => day.energyKcal > 0);
  if (logged.length === 0) return { ...ZERO };
  const totals = weekTotals(byDate);
  return {
    energyKcal: Math.round(totals.energyKcal / logged.length),
    proteinG: Math.round(totals.proteinG / logged.length),
    carbsG: Math.round(totals.carbsG / logged.length),
    fatG: Math.round(totals.fatG / logged.length),
  };
}

/** Bar heights 0..1 against the target; over-target days cap at 1. */
export function barHeights(
  values: readonly number[],
  target: number | null | undefined,
): number[] {
  const scale =
    target && target > 0 && Number.isFinite(target)
      ? target
      : Math.max(...values, 1);
  return values.map((value) =>
    Math.max(0, Math.min(1, (Number.isFinite(value) ? value : 0) / scale)),
  );
}
