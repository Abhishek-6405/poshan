import { isValidLocalDate, localDateOf, type MealItem, type MealLog } from "@poshan/shared";

export function loggingDate(params: URLSearchParams): string | null {
  const dates = params.getAll("date");
  return dates.length > 1 ? "" : dates[0] ?? null;
}

export function dateRoute(path: string, date: string | null): string {
  if (date === null) return path;
  const url = new URL(path, "https://poshan.invalid");
  url.searchParams.set("date", date);
  return url.pathname + url.search + url.hash;
}

export function validLoggingDate(date: string | null, today: string): boolean {
  return date === null || (isValidLocalDate(date) && date <= today);
}

export function loggingTimestamp(date: string | null, timezone: string, now = new Date()): string | undefined {
  if (date === null) return undefined;
  const today = localDateOf(now, timezone);
  if (validLoggingDate(date, today)) {
    const instant = date === today ? now.toISOString() : zonedTimeToIso(date, 12, 0, 0, timezone);
    if (localDateOf(new Date(instant), timezone) === date) return instant;
  }
  throw new Error("Choose a valid logging date.");
}

export async function submitForDay<Body extends object, Result extends { day: { date: string } }>(
  body: Body,
  date: string | null,
  timezone: string,
  write: (request: Body & { loggedAt?: string }) => Promise<Result>,
  now?: Date,
): Promise<Result> {
  const loggedAt = loggingTimestamp(date, timezone, now);
  const result = await write(loggedAt ? { ...body, loggedAt } : body);
  if (date !== null && result.day.date !== date) {
    throw new Error("The meal was returned for a different day. Check Food Log before trying again.");
  }
  return result;
}

export function createDaySummaryGate() {
  let key = "";
  let readVersion = 0;
  let writeVersion = 0;
  return {
    select(nextKey: string) {
      if (key === nextKey) return;
      key = nextKey;
      readVersion += 1;
      writeVersion += 1;
    },
    isSelected: (selectedKey: string) => selectedKey === key,
    cancelReads: () => { readVersion += 1; },
    startRead(selectedKey: string) {
      const version = ++readVersion;
      return () => selectedKey === key && version === readVersion;
    },
    startWrite(selectedKey: string) {
      const version = ++writeVersion;
      return () => {
        if (selectedKey !== key) return "ignore";
        if (version !== writeVersion) return "refresh";
        readVersion += 1;
        return "adopt";
      };
    },
  };
}

export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftDate(date, -((weekday + 6) % 7));
}
export function weekDates(date: string): string[] {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, index) => shiftDate(start, index));
}
export function monthRange(date: string): { from: string; to: string } {
  const from = `${date.slice(0, 7)}-01`;
  const value = new Date(`${from}T12:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + 1);
  return { from, to: shiftDate(value.toISOString().slice(0, 10), -1) };
}
export function shiftMonth(date: string, months: number): string {
  const value = new Date(`${date.slice(0, 7)}-01T12:00:00Z`);
  value.setUTCMonth(value.getUTCMonth() + months);
  return value.toISOString().slice(0, 10);
}
export function calendarDates(date: string): (string | null)[] {
  const { from, to } = monthRange(date);
  const padding = (new Date(`${from}T12:00:00Z`).getUTCDay() + 6) % 7;
  return [...Array<null>(padding).fill(null), ...Array.from(
    { length: Number(to.slice(8)) }, (_, index) => shiftDate(from, index),
  )];
}
export function caloriePercent(value: number, target: number | null | undefined): number | null {
  return target && target > 0 ? Math.max(0, value / target * 100) : null;
}
export function mealSubtotal(items: readonly MealItem[]) {
  return items.reduce((sum, item) => ({
    energyKcal: sum.energyKcal + item.nutrition.energyKcal,
    proteinG: sum.proteinG + item.nutrition.proteinG,
    fatG: sum.fatG + item.nutrition.fatG,
    carbsG: sum.carbsG + item.nutrition.carbsG,
    grams: sum.grams + item.nutrition.grams,
  }), { energyKcal: 0, proteinG: 0, fatG: 0, carbsG: 0, grams: 0 });
}
export function mealGroups(meals: readonly MealLog[], hidden: ReadonlySet<string> = new Set()) {
  return [...meals].sort((a, b) => Date.parse(a.loggedAt) - Date.parse(b.loggedAt))
    .map((meal) => {
      const items = meal.items.filter((item) => !hidden.has(item.id));
      return { meal, items, totals: mealSubtotal(items) };
    }).filter((group) => group.items.length > 0);
}
export function mealTime(loggedAt: string, timezone: string, language: string): string {
  return new Intl.DateTimeFormat(language, {
    hour: "numeric", minute: "2-digit", timeZone: timezone, numberingSystem: "latn",
  }).format(new Date(loggedAt));
}
export function dateText(date: string, language: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC", numberingSystem: "latn" })
    .format(new Date(`${date}T12:00:00Z`));
}

/** Wall-clock offset of a timezone at an instant, in milliseconds. */
function timezoneOffsetMs(ms: number, timezone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(ms)).map((part) => [part.type, part.value]),
  );
  return Date.UTC(
    Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour), Number(parts.minute), Number(parts.second),
  ) - ms;
}

/** Clock time of day of an instant, read in the given timezone. */
export function timeOfDayIn(iso: string, timezone: string): { hour: number; minute: number; second: number } {
  const ms = Date.parse(iso);
  const shifted = new Date(ms + timezoneOffsetMs(ms, timezone));
  return { hour: shifted.getUTCHours(), minute: shifted.getUTCMinutes(), second: shifted.getUTCSeconds() };
}

/**
 * The instant at the given wall-clock time on a calendar date in a timezone,
 * as an offset-aware ISO string. Two passes converge across DST changes; a
 * nonexistent clock time (spring forward) lands on the nearest valid instant.
 */
export function zonedTimeToIso(date: string, hour: number, minute: number, second: number, timezone: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  let ms = guess - timezoneOffsetMs(guess, timezone);
  ms = guess - timezoneOffsetMs(ms, timezone);
  return new Date(ms).toISOString();
}

/** Same time of day as the source meal, on the target date, in the user's timezone. */
export function copyTimestamp(sourceLoggedAt: string, targetDate: string, timezone: string): string {
  const time = timeOfDayIn(sourceLoggedAt, timezone);
  return zonedTimeToIso(targetDate, time.hour, time.minute, time.second, timezone);
}

/** Runs one copy at a time, keeps successes and reports failures for retry. */
export async function copySequentially<T>(
  items: readonly T[],
  copyOne: (item: T) => Promise<void>,
): Promise<{ succeeded: T[]; failed: T[] }> {
  const succeeded: T[] = [];
  const failed: T[] = [];
  for (const item of items) {
    try {
      await copyOne(item);
      succeeded.push(item);
    } catch {
      failed.push(item);
    }
  }
  return { succeeded, failed };
}

/** True when the target day already holds the same meal type at the same instant with identical items. */
export function hasIdenticalMeal(
  source: MealLog,
  targetMeals: readonly MealLog[],
  targetLoggedAt: string,
): boolean {
  const signature = (items: readonly MealItem[]) =>
    items.map((item) => `${item.name}|${item.quantity}|${item.unitName}`).sort().join("\n");
  const at = Date.parse(targetLoggedAt);
  return targetMeals.some(
    (meal) =>
      meal.mealType === source.mealType &&
      Date.parse(meal.loggedAt) === at &&
      signature(meal.items) === signature(source.items),
  );
}
