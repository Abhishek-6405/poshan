import {
  CALORIE_FLOOR,
  OnboardingCompleteRequestSchema,
  WEIGHT_LOSS_RATE_PCT,
  applyCalorieFloor,
  buildInitialTargets,
  calculateCalorieTarget,
  calculateMacroSplit,
  checkGoalAllowed,
  clampWeeklyRatePct,
  estimateStartingTdee,
  getWeekStartDate,
  mifflinStJeorBmr,
} from '@poshan/shared';

const NOW = new Date('2026-09-28T10:00:00.000Z');

describe('BMR and starting TDEE', () => {
  it('uses Mifflin-St Jeor for men', () => {
    // 10*80 + 6.25*180 - 5*30 + 5
    expect(
      mifflinStJeorBmr({ weightKg: 80, heightCm: 180, ageYears: 30, sex: 'MALE' }),
    ).toBe(1780);
  });

  it('uses Mifflin-St Jeor for women', () => {
    // 10*60 + 6.25*165 - 5*25 - 161
    expect(
      mifflinStJeorBmr({ weightKg: 60, heightCm: 165, ageYears: 25, sex: 'FEMALE' }),
    ).toBeCloseTo(1345.25);
  });

  it('uses the male constant for OTHER and PREFER_NOT_TO_SAY', () => {
    const base = { weightKg: 70, heightCm: 170, ageYears: 40 };
    const male = mifflinStJeorBmr({ ...base, sex: 'MALE' });
    expect(mifflinStJeorBmr({ ...base, sex: 'OTHER' })).toBe(male);
    expect(mifflinStJeorBmr({ ...base, sex: 'PREFER_NOT_TO_SAY' })).toBe(male);
  });

  it('multiplies BMR by the activity level', () => {
    expect(estimateStartingTdee(1780, 'SEDENTARY')).toBeCloseTo(2136);
    expect(estimateStartingTdee(1780, 'MODERATE')).toBeCloseTo(2759);
    expect(estimateStartingTdee(1780, 'VERY_ACTIVE')).toBeCloseTo(3382);
  });

  it('keeps maintenance at the starting TDEE with a plain-language explanation', () => {
    const result = buildInitialTargets({
      weightKg: 80,
      heightCm: 180,
      ageYears: 30,
      sex: 'MALE',
      activityLevel: 'MODERATE',
      goal: 'MAINTENANCE',
      doctorSupervised: false,
    });
    expect(result.bmrKcal).toBe(1780);
    expect(result.tdeeKcal).toBe(2759);
    expect(result.caloriesKcal).toBe(2760);
    expect(result.explanation).toContain('2,759');
  });
});

describe('Calorie floors', () => {
  it('uses 1200 for female and 1500 for male, OTHER and PREFER_NOT_TO_SAY', () => {
    expect(applyCalorieFloor(900, 'FEMALE', false)).toEqual({
      caloriesKcal: 1200,
      floorApplied: true,
    });
    expect(applyCalorieFloor(900, 'MALE', false).caloriesKcal).toBe(1500);
    expect(applyCalorieFloor(900, 'OTHER', false).caloriesKcal).toBe(1500);
    expect(applyCalorieFloor(900, 'PREFER_NOT_TO_SAY', false).caloriesKcal).toBe(1500);
    expect(CALORIE_FLOOR.OTHER).toBe(CALORIE_FLOOR.MALE);
  });

  it('leaves calories above the floor untouched', () => {
    expect(applyCalorieFloor(1800, 'FEMALE', false)).toEqual({
      caloriesKcal: 1800,
      floorApplied: false,
    });
  });

  it('skips the floor only when doctor-supervised', () => {
    expect(applyCalorieFloor(900, 'FEMALE', true)).toEqual({
      caloriesKcal: 900,
      floorApplied: false,
    });
  });

  it('applies the floor inside the fat-loss target', () => {
    // Small, older, sedentary woman: TDEE is already near the floor.
    const result = buildInitialTargets({
      weightKg: 45,
      heightCm: 150,
      ageYears: 60,
      sex: 'FEMALE',
      activityLevel: 'SEDENTARY',
      goal: 'FAT_LOSS',
      doctorSupervised: false,
    });
    expect(result.caloriesKcal).toBe(1200);
    expect(result.floorApplied).toBe(true);
  });
});

describe('Under-18 fat-loss block', () => {
  it('rejects fat loss for a 16-year-old', () => {
    const result = checkGoalAllowed('FAT_LOSS', '2010-01-15', NOW);
    expect(result.ok).toBe(false);
  });

  it('allows other goals for a 16-year-old', () => {
    expect(checkGoalAllowed('MAINTENANCE', '2010-01-15', NOW).ok).toBe(true);
    expect(checkGoalAllowed('MUSCLE_GAIN', '2010-01-15', NOW).ok).toBe(true);
  });

  it('allows fat loss on the 18th birthday but not the day before', () => {
    expect(checkGoalAllowed('FAT_LOSS', '2008-09-28', NOW).ok).toBe(true);
    expect(checkGoalAllowed('FAT_LOSS', '2008-09-29', NOW).ok).toBe(false);
  });

  it('requires a date of birth for every goal', () => {
    expect(checkGoalAllowed('MAINTENANCE', null, NOW).ok).toBe(false);
    expect(checkGoalAllowed('FAT_LOSS', undefined, NOW).ok).toBe(false);
  });

  it('rejects an under-18 fat-loss onboarding request at validation', () => {
    const twelveYearsAgo = `${new Date().getUTCFullYear() - 12}-01-01`;
    const result = OnboardingCompleteRequestSchema.safeParse({
      consentHealth: true,
      displayName: 'Asha',
      dateOfBirth: twelveYearsAgo,
      sex: 'FEMALE',
      heightCm: 150,
      weightKg: 45,
      activityLevel: 'LIGHT',
      dietType: 'VEGETARIAN',
      goalType: 'FAT_LOSS',
      language: 'EN',
      gentleMode: false,
    });
    expect(result.success).toBe(false);
  });

  it('rejects onboarding without health-data consent', () => {
    const result = OnboardingCompleteRequestSchema.safeParse({
      consentHealth: false,
      displayName: 'Ravi',
      dateOfBirth: '1995-05-10',
      sex: 'MALE',
      heightCm: 175,
      weightKg: 75,
      activityLevel: 'MODERATE',
      dietType: 'NON_VEGETARIAN',
      goalType: 'MAINTENANCE',
      language: 'HI',
      gentleMode: false,
    });
    expect(result.success).toBe(false);
  });
});

describe('Weight-loss rate cap', () => {
  it('caps fat loss at 1% of body weight per week', () => {
    expect(clampWeeklyRatePct('FAT_LOSS', 2)).toBe(WEIGHT_LOSS_RATE_PCT.MAX);
    expect(clampWeeklyRatePct('FAT_LOSS', 0.75)).toBe(0.75);
  });

  it('defaults to 0.5% per week when no rate is given', () => {
    expect(clampWeeklyRatePct('FAT_LOSS', undefined)).toBe(0.5);
  });

  it('uses the capped rate for the calorie deficit', () => {
    // 1% of 100 kg = 1 kg/week = 7700 / 7 = 1100 kcal/day deficit.
    const result = calculateCalorieTarget({
      tdeeKcal: 3000,
      goal: 'FAT_LOSS',
      weightKg: 100,
      sex: 'MALE',
      doctorSupervised: false,
      weeklyRatePct: 5,
    });
    expect(result.weeklyRatePct).toBe(1);
    expect(result.caloriesKcal).toBe(1900);
  });

  it('adds a surplus for muscle gain and none for maintenance', () => {
    const base = { tdeeKcal: 2500, weightKg: 70, sex: 'MALE' as const, doctorSupervised: false };
    expect(calculateCalorieTarget({ ...base, goal: 'MAINTENANCE' }).caloriesKcal).toBe(2500);
    expect(
      calculateCalorieTarget({ ...base, goal: 'MUSCLE_GAIN' }).caloriesKcal,
    ).toBeGreaterThan(2500);
  });
});

describe('Protein / fat / carbs split', () => {
  it('splits maintenance calories for a 70 kg user', () => {
    // protein 1.6 g/kg = 112 g; fat 25% of 2000 = 55.6 g; carbs = rest.
    expect(calculateMacroSplit(2000, 70, 'MAINTENANCE')).toEqual({
      proteinG: 112,
      fatG: 56,
      carbsG: 263,
    });
  });

  it('keeps protein within 1.6-2.2 g/kg by goal', () => {
    expect(calculateMacroSplit(2000, 70, 'FAT_LOSS').proteinG).toBe(140);
    expect(calculateMacroSplit(2000, 70, 'MUSCLE_GAIN').proteinG).toBe(126);
    expect(calculateMacroSplit(2000, 70, 'RECOMPOSITION').proteinG).toBe(154);
  });

  it('never drops fat below 0.6 g/kg or carbs below zero', () => {
    const split = calculateMacroSplit(1500, 120, 'RECOMPOSITION');
    expect(split.fatG).toBeGreaterThanOrEqual(Math.round(120 * 0.6));
    expect(split.carbsG).toBeGreaterThanOrEqual(0);
  });

  it('adds up to roughly the calorie target', () => {
    const { proteinG, fatG, carbsG } = calculateMacroSplit(2200, 75, 'FAT_LOSS');
    const total = proteinG * 4 + fatG * 9 + carbsG * 4;
    expect(Math.abs(total - 2200)).toBeLessThanOrEqual(10);
  });
});

describe('Week start date', () => {
  it('returns Monday 00:00 UTC', () => {
    expect(getWeekStartDate(new Date('2026-10-01T15:00:00.000Z')).toISOString()).toBe(
      '2026-09-28T00:00:00.000Z',
    );
    expect(getWeekStartDate(new Date('2026-09-28T00:30:00.000Z')).toISOString()).toBe(
      '2026-09-28T00:00:00.000Z',
    );
  });
});
