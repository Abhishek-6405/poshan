import {
  COMPANION_STAGES,
  XP_RULES,
  XpKindSchema,
  companionMood,
  computeLoggingStreak,
  rewardMessage,
  stageForXp,
  streakMessage,
  xpFor,
  xpKindsForDay,
} from '@poshan/shared';

const TODAY = '2026-09-28';

function daysBefore(n: number): string {
  const d = new Date(`${TODAY}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** Logged on each of these "days ago" (0 = today). */
const logged = (...ago: number[]) => ago.map(daysBefore);
const range = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, i) => from - i);

describe('Logging streak', () => {
  it('counts consecutive local days', () => {
    expect(computeLoggingStreak(logged(2, 1, 0), TODAY).current).toBe(3);
  });

  it('today is pending, not missed, until the day ends', () => {
    const s = computeLoggingStreak(logged(2, 1), TODAY);
    expect(s.current).toBe(2);
    expect(s.loggedToday).toBe(false);
    expect(s.lastSevenDays[6]).toEqual({ date: TODAY, mark: 'pending' });
  });

  it('earns a freeze after 7 days and uses it on a missed day automatically', () => {
    // logged 9..3 days ago (7 days), missed 2 days ago, logged yesterday and today
    const s = computeLoggingStreak(logged(...range(9, 3), 1, 0), TODAY);
    expect(s.current).toBe(9);
    expect(s.freezesAvailable).toBe(0);
    expect(s.freezeUsedRecently).toBe(true);
    expect(s.lastSevenDays.find((d) => d.date === daysBefore(2))?.mark).toBe(
      'frozen',
    );
  });

  it('stores at most 2 freezes', () => {
    expect(
      computeLoggingStreak(logged(...range(27, 0)), TODAY).freezesAvailable,
    ).toBe(2);
  });

  it('starts fresh after a missed day with no freeze, and marks a comeback', () => {
    const s = computeLoggingStreak(logged(5, 4, 0), TODAY);
    expect(s.current).toBe(1);
    expect(s.longest).toBe(2);
    expect(s.comebackToday).toBe(true);
  });

  it('the very first day is not a comeback', () => {
    expect(computeLoggingStreak(logged(0), TODAY).comebackToday).toBe(false);
  });

  it('never uses shaming words', () => {
    const states = [
      computeLoggingStreak([], TODAY),
      computeLoggingStreak(logged(5, 4, 0), TODAY),
      computeLoggingStreak(logged(3, 2, 1), TODAY),
      computeLoggingStreak(logged(...range(9, 3), 1, 0), TODAY),
    ];
    for (const s of states) {
      expect(streakMessage(s)).not.toMatch(
        /fail|lost|broke|lazy|bad|shame|missed/i,
      );
    }
  });
});

describe('Companion XP rules', () => {
  const base = {
    mealsLogged: 0,
    loggedMealTypes: [] as string[],
    proteinEatenG: 0,
    proteinTargetG: 100,
    weighedIn: false,
    comeback: false,
  };

  it('only rewards consistency behaviours', () => {
    expect(XpKindSchema.options).toEqual([
      'LOG_MEAL',
      'ALL_MAIN_MEALS',
      'PROTEIN_TARGET',
      'WEIGH_IN',
      'COMEBACK',
    ]);
    expect(Object.keys(XP_RULES).join(' ')).not.toMatch(
      /WEIGHT_LOSS|DEFICIT|CALORIES|LOST/i,
    );
  });

  it('nothing logged = no XP', () => {
    expect(xpKindsForDay(base)).toEqual([]);
  });

  it('logging a meal, all main meals and hitting protein', () => {
    expect(
      xpKindsForDay({ ...base, mealsLogged: 1, loggedMealTypes: ['LUNCH'] }),
    ).toEqual(['LOG_MEAL']);
    expect(
      xpKindsForDay({
        ...base,
        mealsLogged: 3,
        loggedMealTypes: ['BREAKFAST', 'LUNCH', 'DINNER'],
        proteinEatenG: 104,
      }),
    ).toEqual(['LOG_MEAL', 'ALL_MAIN_MEALS', 'PROTEIN_TARGET']);
  });

  it('weigh-in and comeback bonus', () => {
    const kinds = xpKindsForDay({ ...base, weighedIn: true, comeback: true });
    expect(kinds).toEqual(['WEIGH_IN', 'COMEBACK']);
    expect(xpFor(kinds)).toBe(XP_RULES.WEIGH_IN + XP_RULES.COMEBACK);
    expect(rewardMessage(kinds)).toMatch(/^Welcome back! \+25 XP/);
  });

  it('stages grow with XP', () => {
    expect(stageForXp(0).stage).toBe(1);
    expect(stageForXp(59).stage).toBe(1);
    expect(stageForXp(60)).toEqual(
      expect.objectContaining({
        stage: 2,
        name: 'Sunny Mango',
        nextStageXp: 150,
      }),
    );
    const last = COMPANION_STAGES[COMPANION_STAGES.length - 1];
    expect(stageForXp(last.minXp + 1000)).toEqual(
      expect.objectContaining({ stage: last.stage, nextStageXp: null }),
    );
  });

  it('mood: sleepy before logging, happy after, proud on a great day', () => {
    expect(
      companionMood({
        loggedToday: false,
        allMainMeals: false,
        proteinHit: false,
      }),
    ).toBe('sleepy');
    expect(
      companionMood({
        loggedToday: true,
        allMainMeals: false,
        proteinHit: false,
      }),
    ).toBe('happy');
    expect(
      companionMood({
        loggedToday: true,
        allMainMeals: false,
        proteinHit: true,
      }),
    ).toBe('proud');
  });
});
