import type {
  ActivityLevel,
  DietType,
  GoalType,
  Language,
  Sex,
} from '@poshan/shared'

/** Display labels and copy shared by onboarding, home and profile screens. */

export const SEX_OPTIONS: { value: Sex; label: string }[] = [
  { value: 'FEMALE', label: 'Female' },
  { value: 'MALE', label: 'Male' },
  { value: 'OTHER', label: 'Other' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
]

export const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string; hint: string }[] = [
  { value: 'SEDENTARY', label: 'Mostly sitting', hint: 'Desk job, little exercise' },
  { value: 'LIGHT', label: 'Lightly active', hint: 'Walks or light exercise 1–3 days a week' },
  { value: 'MODERATE', label: 'Moderately active', hint: 'Exercise 3–5 days a week' },
  { value: 'ACTIVE', label: 'Very active', hint: 'Hard exercise 6–7 days a week' },
  { value: 'VERY_ACTIVE', label: 'Athlete level', hint: 'Physical job or training twice a day' },
]

export const DIET_OPTIONS: { value: DietType; label: string }[] = [
  { value: 'VEGETARIAN', label: 'Vegetarian' },
  { value: 'EGGETARIAN', label: 'Eggetarian' },
  { value: 'NON_VEGETARIAN', label: 'Non-vegetarian' },
  { value: 'JAIN', label: 'Jain' },
  { value: 'VEGAN', label: 'Vegan' },
]

export const GOAL_OPTIONS: { value: GoalType; label: string; hint: string }[] = [
  { value: 'FAT_LOSS', label: 'Lose fat', hint: 'Gently, at a safe pace' },
  { value: 'MAINTENANCE', label: 'Stay where I am', hint: 'Eat well and feel good' },
  { value: 'MUSCLE_GAIN', label: 'Build muscle', hint: 'A small, steady surplus' },
  { value: 'RECOMPOSITION', label: 'Recomposition', hint: 'Lose a little fat, gain some muscle' },
]

export const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  { value: 'EN', label: 'English' },
  { value: 'HI', label: 'हिन्दी (Hindi)' },
  { value: 'MR', label: 'मराठी (Marathi)' },
]

export function labelFor<T extends string>(
  options: { value: T; label: string }[],
  value: T | null | undefined,
): string {
  return options.find((o) => o.value === value)?.label ?? '—'
}

/** Friendly names for portion units in pickers and result rows. */
export const UNIT_LABELS: Record<string, string> = {
  katori: 'katori (bowl)',
  plate: 'plate',
  piece: 'piece',
  glass: 'glass',
  cup: 'cup',
  spoon: 'spoon',
  handful: 'handful',
  serving: 'serving',
  pack: 'pack',
  g: 'g',
  ml: 'ml',
}

export function unitLabel(name: string): string {
  return UNIT_LABELS[name] ?? name
}

export const MEDICAL_DISCLAIMER =
  'Poshan gives general wellness guidance, not medical advice. If you are pregnant, have a medical condition, or take medication, please check with a doctor before changing how you eat.'
