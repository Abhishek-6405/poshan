import {
  generateWeeklyPlan,
  pricedServing,
  type PlanCandidate,
} from './planner';
import {
  activeFestival,
  combineGroceries,
  fastingSafeCalories,
  festivalAllows,
  habitPercent,
  indianRda,
  nutrientCoverage,
  StepsRequestSchema,
  LifestyleSettingsSchema,
  isPlainFastingStaple,
  smartMealTip,
} from '@poshan/shared';

const candidates: PlanCandidate[] = Array.from({ length: 20 }, (_, index) => ({
  id: `dish-${index}`,
  foodId: `dish-${index}`,
  recipeId: null,
  name: `Dish ${index}`,
  caloriesKcal: 200,
  proteinG: 10,
  carbsG: 25,
  fatG: 6.67,
  pricePer100g: 4 + index * 0.05,
  ingredients: [
    { name: 'Rice', grams: 50 },
    { name: 'Dal', grams: 50 },
  ],
}));
const targets = { caloriesKcal: 2000, proteinG: 100, carbsG: 250, fatG: 66.7 };

describe('C4b planning and wellbeing rules', () => {
  it('applies one-day Ekadashi only on that date, leaving six normal diet days', () => {
    const fastingCandidates = candidates.map((candidate) => ({
      ...candidate,
      id: `fast-${candidate.id}`,
      foodId: `fast-${candidate.id}`,
    }));
    const normal = { candidates, targets, mode: null };
    const fast = {
      candidates: fastingCandidates,
      targets: {
        caloriesKcal: 2200,
        proteinG: 110,
        carbsG: 275,
        fatG: targets.fatG * 1.1,
      },
      mode: 'EKADASHI' as const,
    };
    const setting = {
      festivalMode: 'EKADASHI' as const,
      festivalStart: '2026-10-09',
      festivalEnd: '2026-10-09',
    };
    const rules = Array.from({ length: 7 }, (_, day) =>
      activeFestival(setting, `2026-10-${String(7 + day).padStart(2, '0')}`)
        ? fast
        : normal,
    );
    const plan = generateWeeklyPlan(
      candidates,
      targets,
      2000,
      '2026-10-07',
      'EKADASHI',
      rules,
    );
    expect(plan.dayModes).toEqual([
      null,
      null,
      'EKADASHI',
      null,
      null,
      null,
      null,
    ]);
    plan.days.forEach((meals, day) =>
      expect(meals.every((meal) => meal.mainId.startsWith('fast-'))).toBe(
        day === 2,
      ),
    );
    expect(plan.dayTargets?.[2].caloriesKcal).toBe(2200);
    expect(plan.dayTargets?.[1].caloriesKcal).toBe(2000);
  });
  it('uses sehri and iftar labels only on Ramadan dates, including both boundaries', () => {
    const normal = { candidates, targets, mode: null };
    const ramadan = { candidates, targets, mode: 'RAMADAN' as const };
    const setting = {
      festivalMode: 'RAMADAN' as const,
      festivalStart: '2026-10-08',
      festivalEnd: '2026-10-09',
    };
    const rules = Array.from({ length: 7 }, (_, day) =>
      activeFestival(setting, `2026-10-${String(7 + day).padStart(2, '0')}`)
        ? ramadan
        : normal,
    );
    const plan = generateWeeklyPlan(
      candidates,
      targets,
      2000,
      '2026-10-07',
      'RAMADAN',
      rules,
    );
    expect(plan.days.map((meals) => meals[0].label)).toEqual([
      'BREAKFAST',
      'Sehri',
      'Sehri',
      'BREAKFAST',
      'BREAKFAST',
      'BREAKFAST',
      'BREAKFAST',
    ]);
    expect(plan.days[1][1].label).toBe('Iftar');
  });
  it('plans 7 complete days within 5% of all targets and the rupee budget', () => {
    const plan = generateWeeklyPlan(
      candidates,
      targets,
      1000,
      '2026-10-07',
      null,
    );
    expect(plan.costInr).toBeLessThanOrEqual(1000);
    for (const day of plan.days) {
      expect(day).toHaveLength(4);
      for (const meal of day) {
        const main = candidates.find(
          (candidate) => candidate.id === meal.mainId,
        )!;
        const portion = meal.items.find((item) => item.foodId === main.id)!;
        expect(
          (main.caloriesKcal * portion.grams) / 100,
        ).toBeGreaterThanOrEqual(meal.caloriesKcal * 0.43);
      }
      for (const key of [
        'caloriesKcal',
        'proteinG',
        'carbsG',
        'fatG',
      ] as const) {
        const total = day.reduce((sum, meal) => sum + meal[key], 0);
        expect(total).toBeGreaterThanOrEqual(
          targets[key] * (key === 'caloriesKcal' ? 0.999999 : 0.95),
        );
        expect(total).toBeLessThanOrEqual(targets[key] * 1.05);
      }
    }
  });
  it('never repeats a main dish more than twice and rejects infeasible budgets', () => {
    const plan = generateWeeklyPlan(
      candidates,
      targets,
      1000,
      '2026-10-07',
      null,
    );
    const counts = new Map<string, number>();
    plan.days
      .flat()
      .forEach((meal) =>
        counts.set(meal.mainId, (counts.get(meal.mainId) ?? 0) + 1),
      );
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
    expect(() =>
      generateWeeklyPlan(candidates, targets, 1, '2026-10-07', null),
    ).toThrow('No safe plan');
  });
  it('uses private price overrides including zero rather than global estimates', () => {
    expect(pricedServing(25, 10)).toBe(10);
    expect(pricedServing(25, 0)).toBe(0);
    expect(pricedServing(25, undefined)).toBe(25);
  });
  it('combines ingredient quantities across all 28 meals', () => {
    const plan = generateWeeklyPlan(
      candidates,
      targets,
      1000,
      '2026-10-07',
      null,
    );
    const list = combineGroceries(plan.days.flat());
    const grams = plan.days
      .flat()
      .flatMap((meal) => meal.items)
      .reduce((sum, item) => sum + item.grams, 0);
    expect(list.map((item) => item.name)).toEqual(['Dal', 'Rice']);
    expect(list.reduce((sum, item) => sum + item.grams, 0)).toBeCloseTo(
      grams,
      -1,
    );
  });
  it('applies dated festival food allowlists and Ramadan meal labels', () => {
    expect(isPlainFastingStaple('Lemon')).toBe(true);
    expect(isPlainFastingStaple('Paneer')).toBe(true);
    expect(isPlainFastingStaple('Lemon rice')).toBe(false);
    expect(isPlainFastingStaple('Paneer biryani')).toBe(false);
    expect(festivalAllows([], 'NAVRATRI')).toBe(false);
    expect(festivalAllows(['NAVRATRI'], 'NAVRATRI')).toBe(true);
    expect(festivalAllows([], 'RAMADAN')).toBe(true);
    const setting = {
      festivalMode: 'NAVRATRI' as const,
      festivalStart: '2026-10-01',
      festivalEnd: '2026-10-10',
    };
    expect(activeFestival(setting, '2026-10-07')).toBe('NAVRATRI');
    expect(activeFestival(setting, '2026-10-11')).toBeNull();
    const plan = generateWeeklyPlan(
      candidates,
      targets,
      1000,
      '2026-10-07',
      'RAMADAN',
    );
    expect(plan.days[0][0].label).toBe('Sehri');
    expect(plan.days[0][1].label).toBe('Iftar');
  });
  it('never increases fasting deficit and preserves calorie floors', () => {
    expect(smartMealTip('VEGETARIAN', 5, 100, 'NAVRATRI')).not.toMatch(
      /egg|chicken|dal|wheat/i,
    );
    expect(smartMealTip('VEGAN', 5, 100, 'UPVAS')).not.toMatch(
      /milk|curd|paneer/i,
    );
    expect(fastingSafeCalories(1600, 1900, 'FEMALE')).toBe(1900);
    expect(fastingSafeCalories(800, null, 'FEMALE')).toBe(1200);
    expect(fastingSafeCalories(800, null, 'OTHER')).toBe(1500);
    expect(fastingSafeCalories(2100, 1900, 'MALE')).toBe(2100);
  });
  it('excludes missing nutrients and never treats unknown values as zero', () => {
    expect(nutrientCoverage([5, null, 5], 20)).toEqual({
      percent: 50,
      missing: 1,
      known: 2,
    });
    expect(nutrientCoverage([null], 20).percent).toBeNull();
    expect(nutrientCoverage([], 20).percent).toBeNull();
  });
  it('selects age and sex RDA reference groups with review-required defaults', () => {
    expect(indianRda(30, 'FEMALE').ironMg).toBe(29);
    expect(indianRda(30, 'MALE').ironMg).toBe(19);
    expect(indianRda(16, 'FEMALE').calciumMg).toBe(1050);
    expect(indianRda(65, 'FEMALE').calciumMg).toBe(1200);
    expect(indianRda(8, 'MALE').vitaminB12Mcg).toBe(1.8);
  });
  it('validates manual steps and editable water/step goals', () => {
    expect(StepsRequestSchema.safeParse({ steps: -1 }).success).toBe(false);
    expect(StepsRequestSchema.safeParse({ steps: 6240 }).success).toBe(true);
    expect(habitPercent(6240, 8000)).toBe(78);
    expect(habitPercent(6, 8)).toBe(75);
    expect(habitPercent(10, 8)).toBe(100);
    expect(
      LifestyleSettingsSchema.safeParse({
        festivalMode: null,
        festivalStart: null,
        festivalEnd: null,
        fastingReminders: false,
        stepsGoal: 8000,
        waterGoalGlasses: 0,
      }).success,
    ).toBe(false);
  });
  it('rejects impossible festival dates instead of normalizing them', () => {
    expect(
      LifestyleSettingsSchema.safeParse({
        festivalMode: 'UPVAS',
        festivalStart: '2026-02-30',
        festivalEnd: '2026-03-02',
        fastingReminders: false,
        stepsGoal: 8000,
        waterGoalGlasses: 8,
      }).success,
    ).toBe(false);
  });
});
