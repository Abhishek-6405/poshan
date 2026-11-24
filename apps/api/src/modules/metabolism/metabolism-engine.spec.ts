import {
  CALORIE_FLOOR,
  METABOLISM,
  blendTdee,
  computeDataTdee,
  computeWeeklyTargets,
  explainWeeklyTargets,
  needsCare,
  type DailyIntake,
  type TrendPoint,
} from '@poshan/shared';

const START = '2026-09-01';
const END = '2026-09-15'; // 14 days after START

function day(n: number): string {
  const d = new Date(`${START}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Weigh-ins at the start and end of a 14-day span: 70.0 -> 69.5 kg trend. */
const TREND: TrendPoint[] = [
  { date: START, weightKg: 70, trendKg: 70 },
  { date: END, weightKg: 69.5, trendKg: 69.5 },
];

/** 10 logged days at 2000 kcal; the other days are simply missing. */
const TEN_DAYS: DailyIntake[] = [0, 1, 2, 4, 5, 7, 8, 10, 12, 14].map((n) => ({
  date: day(n),
  kcal: 2000,
}));

const window = { windowStart: '2026-08-20', windowEnd: '2026-09-16' };

describe('Data TDEE', () => {
  it('uses only logged days and the trend change: 2000 - (-0.5 x 7700) / 14 = 2275', () => {
    const r = computeDataTdee({ intake: TEN_DAYS, trend: TREND, ...window });
    expect(r.reason).toBe('OK');
    expect(r.foodDays).toBe(10);
    expect(r.avgIntakeKcal).toBe(2000); // missing days were NOT counted as 0
    expect(r.spanDays).toBe(14);
    expect(r.dataTdee).toBeCloseTo(2275);
  });

  it('skips days the user marked as incomplete', () => {
    const intake = [
      ...TEN_DAYS,
      { date: day(3), kcal: 600, incomplete: true },
      { date: day(6), kcal: 500, incomplete: true },
    ];
    const r = computeDataTdee({ intake, trend: TREND, ...window });
    expect(r.foodDays).toBe(10);
    expect(r.avgIntakeKcal).toBe(2000);
  });

  it('needs at least 7 logged days', () => {
    const r = computeDataTdee({
      intake: TEN_DAYS.slice(0, 6),
      trend: TREND,
      ...window,
    });
    expect(r.dataTdee).toBeNull();
    expect(r.reason).toBe('NOT_ENOUGH_FOOD_DAYS');
  });

  it('needs 2 weigh-ins spanning the window', () => {
    const one = computeDataTdee({
      intake: TEN_DAYS,
      trend: [TREND[0]],
      ...window,
    });
    expect(one.reason).toBe('NOT_ENOUGH_WEIGH_INS');
    const close = computeDataTdee({
      intake: TEN_DAYS,
      trend: [TREND[0], { date: day(5), weightKg: 69.9, trendKg: 69.9 }],
      ...window,
    });
    expect(close.reason).toBe('NOT_ENOUGH_WEIGH_INS');
  });

  it('rejects impossible results from unusual logs', () => {
    const tiny = TEN_DAYS.map((d) => ({ ...d, kcal: 300 }));
    const flat: TrendPoint[] = [
      { date: START, weightKg: 70, trendKg: 70 },
      { date: END, weightKg: 70, trendKg: 70 },
    ];
    expect(
      computeDataTdee({ intake: tiny, trend: flat, ...window }).reason,
    ).toBe('IMPLAUSIBLE');
  });
});

describe('Blend confidence', () => {
  it('0 food days = formula only', () => {
    expect(blendTdee(2000, { dataTdee: null, foodDays: 0 })).toEqual({
      blendedTdee: 2000,
      confidence: 0,
    });
  });

  it('7 days = half and half', () => {
    const r = blendTdee(2000, { dataTdee: 2400, foodDays: 7 });
    expect(r.confidence).toBe(0.5);
    expect(r.blendedTdee).toBe(2200);
  });

  it('14 or more days = data', () => {
    expect(blendTdee(2000, { dataTdee: 2400, foodDays: 14 }).blendedTdee).toBe(
      2400,
    );
    expect(blendTdee(2000, { dataTdee: 2400, foodDays: 25 }).confidence).toBe(
      1,
    );
  });
});

const BASE = {
  weightKg: 60,
  sex: 'FEMALE' as const,
  ageYears: 30,
  doctorSupervised: false,
  weeklyRatePct: 0.5,
  previousCaloriesKcal: null,
  care: false,
};

describe('Weekly targets: safety', () => {
  it('rounds up when nearest-10 would cross a fractional deficit bound', () => {
    const result = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 2603,
      goal: 'FAT_LOSS',
      previousCaloriesKcal: 1500,
    });
    expect(result.rateCapped).toBe(true);
    expect(result.caloriesKcal).toBe(1950);
    expect(result.caloriesKcal).toBeGreaterThanOrEqual(1943);
  });

  it('keeps nearest-10 rounding when neither lower bound binds', () => {
    const result = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 2103,
      goal: 'MAINTENANCE',
    });
    expect(result.caloriesKcal).toBe(2100);
    expect(result.rateCapped).toBe(false);
    expect(result.floorApplied).toBe(false);
  });

  it.each(['FEMALE', 'MALE'] as const)(
    'keeps the %s floor when a fractional cap is just below it',
    (sex) => {
      const floor = CALORIE_FLOOR[sex];
      const result = computeWeeklyTargets({
        ...BASE,
        sex,
        blendedTdee: floor + 657,
        weeklyRatePct: 1,
        previousCaloriesKcal: floor - 160,
        goal: 'FAT_LOSS',
      });
      expect(result.caloriesKcal).toBe(floor);
      expect(result.floorApplied).toBe(true);
    },
  );

  it('never goes below the calorie floor', () => {
    const r = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 1300,
      goal: 'FAT_LOSS',
    });
    expect(r.caloriesKcal).toBe(CALORIE_FLOOR.FEMALE);
    expect(r.floorApplied).toBe(true);
  });

  it('uses the higher floor for OTHER', () => {
    const r = computeWeeklyTargets({
      ...BASE,
      sex: 'OTHER',
      blendedTdee: 1400,
      goal: 'FAT_LOSS',
    });
    expect(r.caloriesKcal).toBe(1500);
  });

  it('lets a doctor-supervised plan go below the floor', () => {
    const r = computeWeeklyTargets({
      ...BASE,
      doctorSupervised: true,
      blendedTdee: 1300,
      goal: 'FAT_LOSS',
    });
    // 60 kg x 0.5% x 7700 / 7 = 330 kcal deficit
    expect(r.caloriesKcal).toBe(970);
    expect(r.floorApplied).toBe(false);
  });

  it('caps the loss rate at 1% of body weight per week', () => {
    const r = computeWeeklyTargets({
      ...BASE,
      weeklyRatePct: 3,
      blendedTdee: 2500,
      goal: 'FAT_LOSS',
    });
    // 60 kg x 1% x 7700 / 7 = 660 kcal max daily deficit
    expect(r.caloriesKcal).toBe(1840);
  });

  it('safety beats the gentle-change limit when the estimate jumps up', () => {
    const r = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 2600,
      goal: 'FAT_LOSS',
      previousCaloriesKcal: 1500,
    });
    // limited to 1650 would mean a 950 kcal deficit; the 1% cap lifts it to 2600 - 660
    expect(r.rateCapped).toBe(true);
    expect(r.caloriesKcal).toBe(1940);
  });

  it('under-18 users never get a fat-loss target', () => {
    const r = computeWeeklyTargets({
      ...BASE,
      ageYears: 16,
      blendedTdee: 2000,
      goal: 'FAT_LOSS',
    });
    expect(r.goalUsed).toBe('MAINTENANCE');
    expect(r.caloriesKcal).toBe(2000);
  });
});

describe('Weekly targets: gentle changes', () => {
  it(`moves at most ${METABOLISM.MAX_WEEKLY_CHANGE_KCAL} kcal per week, up or down`, () => {
    const up = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 2500,
      goal: 'MAINTENANCE',
      previousCaloriesKcal: 2000,
    });
    expect(up.caloriesKcal).toBe(2150);
    expect(up.changeLimited).toBe(true);
    const down = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 1600,
      goal: 'MAINTENANCE',
      previousCaloriesKcal: 2000,
    });
    expect(down.caloriesKcal).toBe(1850);
  });

  it('small changes pass through untouched', () => {
    const r = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 2050,
      goal: 'MAINTENANCE',
      previousCaloriesKcal: 2000,
    });
    expect(r.caloriesKcal).toBe(2050);
    expect(r.changeLimited).toBe(false);
  });

  it('explains the change in plain language', () => {
    const data = computeDataTdee({ intake: TEN_DAYS, trend: TREND, ...window });
    const result = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 2275,
      goal: 'MAINTENANCE',
      previousCaloriesKcal: 2000,
    });
    const text = explainWeeklyTargets({
      formulaTdee: 1900,
      blendedTdee: 2275,
      confidence: 0.71,
      data,
      result,
      previousCaloriesKcal: 2000,
    });
    expect(text).toContain('burned about 2,275 kcal a day');
    expect(text).toContain("Next week's target is 2,150 kcal");
    expect(text).toContain('gently');
  });
});

describe('Care rule', () => {
  const low = (n: number, kcal: number): DailyIntake[] =>
    Array.from({ length: n }, (_, i) => ({ date: day(i), kcal }));

  it('triggers after 7+ days far below the floor', () => {
    expect(needsCare(low(8, 700), 'FEMALE', day(13))).toBe(true);
  });

  it('does not trigger with fewer than 7 logged days or normal intake', () => {
    expect(needsCare(low(6, 700), 'FEMALE', day(13))).toBe(false);
    expect(needsCare(low(10, 1100), 'FEMALE', day(13))).toBe(false);
  });

  it('never lowers targets while care is active', () => {
    const r = computeWeeklyTargets({
      ...BASE,
      blendedTdee: 1700,
      goal: 'FAT_LOSS',
      previousCaloriesKcal: 1800,
      care: true,
    });
    expect(r.caloriesKcal).toBe(1800);
    expect(r.careHeld).toBe(true);
  });
});
