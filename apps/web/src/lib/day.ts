import { t, locale } from "../i18n/index.ts";
import {
  DEFAULT_TIMEZONE,
  defaultMealTypeFor,
  localDateOf,
  localHourOf,
  type MealType,
} from "@poshan/shared";
import { useAuthStore } from "./api.ts";

export function useTimezone(): string {
  return useAuthStore((s) => s.me?.profile?.timezone) || DEFAULT_TIMEZONE;
}

export function todayIn(timezone: string): string {
  return localDateOf(new Date(), timezone);
}

export function currentMealType(timezone: string): MealType {
  return defaultMealTypeFor(localHourOf(new Date(), timezone));
}

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: "Breakfast",
  LUNCH: "Lunch",
  DINNER: "Dinner",
  SNACK: "Snack",
};

export function formatDayLabel(date: string, today: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  const todayDate = new Date(`${today}T00:00:00.000Z`);
  const diff = Math.round((d.getTime() - todayDate.getTime()) / 86_400_000);
  if (diff === 0) return t("Today");
  if (diff === -1) return t("Yesterday");
  if (diff === 1) return t("Tomorrow");
  return d.toLocaleDateString(locale(), {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
