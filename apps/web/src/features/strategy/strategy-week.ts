import {
  addDays,
  daysBetween,
  isValidLocalDate,
  localDateOf,
  weekStartOf,
  type GoalType,
  type MacroTarget,
} from "@poshan/shared";

/** Date-only inputs are already local. ISO timestamps are converted first. */
export function nextWeeklyUpdate(todayIso: string, timezone: string) {
  const today = todayIso.includes("T")
    ? localDateOf(new Date(todayIso), timezone)
    : todayIso;
  const date = addDays(mondayOf(today), 7);
  return { date, daysUntil: daysBetween(today, date) };
}

function mondayOf(date: string): string {
  if (!isValidLocalDate(date)) throw new RangeError("Invalid local date");
  return weekStartOf(date);
}

export function currentWeekDates(todayIso: string): string[] {
  const monday = mondayOf(todayIso);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export function weekTargetPills(
  target: Pick<MacroTarget, "caloriesKcal" | "proteinG"> | null,
  dates: readonly string[],
) {
  if (target === null) return [];
  const { caloriesKcal, proteinG } = target;
  return dates.map((date) => ({ date, caloriesKcal, proteinG }));
}

export const goalLabelKey = {
  FAT_LOSS: "Lose fat",
  MAINTENANCE: "Stay where I am",
  MUSCLE_GAIN: "Build muscle",
  RECOMPOSITION: "Recomposition",
} as const satisfies Record<GoalType, string>;
