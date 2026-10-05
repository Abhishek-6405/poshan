/**
 * Streaks, XP and the Mango companion. XP rewards consistency only,
 * never weight lost or calories cut. Messages never shame.
 */

import { z } from 'zod';
import { BuddyTypeSchema } from './buddy';
import { addDays } from './dates';

// --- XP ---

export const XpKindSchema = z.enum([
  'LOG_MEAL',
  'ALL_MAIN_MEALS',
  'PROTEIN_TARGET',
  'WEIGH_IN',
  'COMEBACK',
]);
export type XpKind = z.infer<typeof XpKindSchema>;

/** XP per behaviour, earned at most once per local day each. */
export const XP_RULES: Record<XpKind, number> = {
  LOG_MEAL: 10,
  ALL_MAIN_MEALS: 15,
  PROTEIN_TARGET: 15,
  WEIGH_IN: 5,
  COMEBACK: 20,
};

export function xpFor(kinds: XpKind[]): number {
  return kinds.reduce((sum, k) => sum + XP_RULES[k], 0);
}

/** Which consistency behaviours a day earns. Inputs are about habits, never weight change. */
export function xpKindsForDay(day: {
  mealsLogged: number;
  loggedMealTypes: string[];
  proteinEatenG: number;
  proteinTargetG: number | null;
  weighedIn: boolean;
  comeback: boolean;
}): XpKind[] {
  const kinds: XpKind[] = [];
  if (day.mealsLogged > 0) kinds.push('LOG_MEAL');
  if (
    ['BREAKFAST', 'LUNCH', 'DINNER'].every((t) =>
      day.loggedMealTypes.includes(t),
    )
  ) {
    kinds.push('ALL_MAIN_MEALS');
  }
  if (
    day.proteinTargetG &&
    day.proteinTargetG > 0 &&
    day.proteinEatenG >= day.proteinTargetG
  ) {
    kinds.push('PROTEIN_TARGET');
  }
  if (day.weighedIn) kinds.push('WEIGH_IN');
  if (day.comeback) kinds.push('COMEBACK');
  return kinds;
}

// --- Companion ---

export const COMPANION_STAGES = [
  { stage: 1, name: 'Little Mango', minXp: 0 },
  { stage: 2, name: 'Sunny Mango', minXp: 60 },
  { stage: 3, name: 'Sprouting Mango', minXp: 150 },
  { stage: 4, name: 'Blossom Mango', minXp: 300 },
  { stage: 5, name: 'Golden Mango', minXp: 500 },
  { stage: 6, name: 'Mango Tree', minXp: 800 },
] as const;

export function stageForXp(xp: number): {
  stage: number;
  name: string;
  minXp: number;
  nextStageXp: number | null;
} {
  let index = 0;
  COMPANION_STAGES.forEach((s, i) => {
    if (xp >= s.minXp) index = i;
  });
  const current = COMPANION_STAGES[index]!;
  const next = COMPANION_STAGES[index + 1];
  return {
    stage: current.stage,
    name: current.name,
    minXp: current.minXp,
    nextStageXp: next ? next.minXp : null,
  };
}

export const CompanionMoodSchema = z.enum(['happy', 'proud', 'sleepy']);
export type CompanionMood = z.infer<typeof CompanionMoodSchema>;

export function companionMood(today: {
  loggedToday: boolean;
  allMainMeals: boolean;
  proteinHit: boolean;
}): CompanionMood {
  if (!today.loggedToday) return 'sleepy';
  return today.allMainMeals || today.proteinHit ? 'proud' : 'happy';
}

export const CompanionViewSchema = z.object({
  name: z.string(),
  buddyType: BuddyTypeSchema.default('MANGO'),
  buddyName: z.string().default('Mango ji'),
  stage: z.number().int(),
  stageName: z.string(),
  xp: z.number().int(),
  stageMinXp: z.number().int(),
  nextStageXp: z.number().int().nullable(),
  mood: CompanionMoodSchema,
});
export type CompanionView = z.infer<typeof CompanionViewSchema>;

// --- Streaks ---

export const FREEZE_EVERY_DAYS = 7;
export const MAX_STORED_FREEZES = 2;

export type DayMark = 'logged' | 'frozen' | 'missed' | 'pending';

export type StreakState = {
  current: number;
  longest: number;
  freezesAvailable: number;
  loggedToday: boolean;
  /** Today is the first logged day after a break (not the very first day ever). */
  comebackToday: boolean;
  /** A freeze covered a missed day during the last 7 days. */
  freezeUsedRecently: boolean;
  lastSevenDays: { date: string; mark: DayMark }[];
};

/**
 * Logging streak by local day. Every 7 logged days in a row earns a freeze
 * (max 2). A missed past day uses a freeze automatically; without one the
 * streak starts fresh. Today is "pending" until the day ends.
 */
export function computeLoggingStreak(
  loggedDates: string[],
  today: string,
): StreakState {
  const logged = new Set(loggedDates.filter((d) => d <= today));
  const sorted = [...logged].sort();
  const marks = new Map<string, DayMark>();
  let current = 0;
  let longest = 0;
  let freezes = 0;
  let comebackRunStart: string | null = null;

  const first = sorted[0];
  if (first) {
    for (let d = first; d <= today; d = addDays(d, 1)) {
      if (logged.has(d)) {
        if (current === 0 && d !== first) comebackRunStart = d;
        else if (current === 0) comebackRunStart = null;
        current += 1;
        longest = Math.max(longest, current);
        if (current % FREEZE_EVERY_DAYS === 0)
          freezes = Math.min(MAX_STORED_FREEZES, freezes + 1);
        marks.set(d, 'logged');
      } else if (d === today) {
        marks.set(d, 'pending');
      } else if (current > 0 && freezes > 0) {
        freezes -= 1;
        marks.set(d, 'frozen');
      } else {
        current = 0;
        comebackRunStart = null;
        marks.set(d, 'missed');
      }
    }
  }

  const lastSevenDays = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return {
      date,
      mark: marks.get(date) ?? (date === today ? 'pending' : 'missed'),
    };
  });
  const loggedToday = logged.has(today);
  return {
    current,
    longest,
    freezesAvailable: freezes,
    loggedToday,
    comebackToday: loggedToday && comebackRunStart === today,
    freezeUsedRecently: lastSevenDays.some((d) => d.mark === 'frozen'),
    lastSevenDays,
  };
}

/** Friendly, never-shaming line about the streak. */
export function streakMessage(s: StreakState): string {
  if (s.comebackToday) return "Welcome back! It's lovely to see you again.";
  if (s.current === 0)
    return 'Every day is a fresh start. Log a meal to begin a streak.';
  if (s.freezeUsedRecently)
    return 'A streak freeze kept your streak safe. Nice to have you here!';
  if (!s.loggedToday) return 'Log something today to keep your streak going.';
  return s.current === 1
    ? 'You logged today. Great start!'
    : `You've logged ${s.current} days in a row. Keep it up!`;
}

export const StreakSummarySchema = z.object({
  current: z.number().int(),
  longest: z.number().int(),
  freezesAvailable: z.number().int(),
  loggedToday: z.boolean(),
  message: z.string(),
  lastSevenDays: z.array(
    z.object({
      date: z.string(),
      mark: z.enum(['logged', 'frozen', 'missed', 'pending']),
    }),
  ),
});
export type StreakSummary = z.infer<typeof StreakSummarySchema>;

export function toStreakSummary(s: StreakState): StreakSummary {
  return {
    current: s.current,
    longest: s.longest,
    freezesAvailable: s.freezesAvailable,
    loggedToday: s.loggedToday,
    message: streakMessage(s),
    lastSevenDays: s.lastSevenDays,
  };
}

/** What a logging action earned; shown as a small celebration. */
export const RewardsSchema = z.object({
  xpGained: z.number().int(),
  kinds: z.array(XpKindSchema),
  levelUp: z
    .object({ stage: z.number().int(), stageName: z.string() })
    .nullable(),
  comeback: z.boolean(),
  message: z.string(),
  streak: StreakSummarySchema,
  companion: CompanionViewSchema,
});
export type Rewards = z.infer<typeof RewardsSchema>;

const XP_LABELS: Record<XpKind, string> = {
  LOG_MEAL: 'logging today',
  ALL_MAIN_MEALS: 'logging all main meals',
  PROTEIN_TARGET: 'reaching your protein target',
  WEIGH_IN: 'your weigh-in',
  COMEBACK: 'coming back',
};

export function rewardMessage(kinds: XpKind[]): string {
  if (kinds.length === 0) return '';
  const xp = xpFor(kinds);
  const prefix = kinds.includes('COMEBACK') ? 'Welcome back! ' : '';
  return `${prefix}+${xp} XP for ${kinds.map((k) => XP_LABELS[k]).join(' and ')}.`;
}
