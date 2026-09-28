import {
  DEFAULT_TIMEZONE,
  defaultMealTypeFor,
  localDateOf,
  localHourOf,
  type MealType,
} from '@poshan/shared'
import { useAuthStore } from './api.ts'

export function useTimezone(): string {
  return useAuthStore((s) => s.me?.profile?.timezone) || DEFAULT_TIMEZONE
}

export function useGentleMode(): boolean {
  return useAuthStore((s) => s.me?.settings.gentleMode ?? s.user?.gentleMode ?? false)
}

export function todayIn(timezone: string): string {
  return localDateOf(new Date(), timezone)
}

export function currentMealType(timezone: string): MealType {
  return defaultMealTypeFor(localHourOf(new Date(), timezone))
}

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  DINNER: 'Dinner',
  SNACK: 'Snack',
}

export function formatDayLabel(date: string, today: string): string {
  const d = new Date(`${date}T00:00:00.000Z`)
  const t = new Date(`${today}T00:00:00.000Z`)
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  if (diff === 1) return 'Tomorrow'
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
}
