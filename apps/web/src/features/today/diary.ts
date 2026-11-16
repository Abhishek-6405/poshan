import type { MealItem, MealLog } from "@poshan/shared";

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
