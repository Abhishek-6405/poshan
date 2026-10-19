import solver from 'javascript-lp-solver';
import { z } from 'zod';
import {
  combineGroceries,
  type Ingredient,
  type PlannedMeal,
  type WeeklyPlan,
  type FestivalMode,
} from '@poshan/shared';

export type PlanCandidate = {
  id: string;
  foodId: string | null;
  recipeId: string | null;
  name: string;
  nameHi?: string | null;
  nameMr?: string | null;
  caloriesKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  pricePer100g: number;
  ingredients: Ingredient[];
  servingGrams?: number;
  ownPrice?: boolean;
};
type Targets = WeeklyPlan['targets'];
export type PlanDayRules = {
  candidates: PlanCandidate[];
  targets: Targets;
  mode: FestivalMode | null;
};
const MACROS = ['caloriesKcal', 'proteinG', 'carbsG', 'fatG'] as const;
const TYPES = ['BREAKFAST', 'LUNCH', 'SNACK', 'DINNER'] as const;
const SHARES = [0.25, 0.3, 0.15, 0.3];
const SolutionSchema = z.record(z.union([z.number(), z.boolean()]));

export function pricedServing(
  estimate: number,
  override: number | undefined,
): number {
  return override ?? estimate;
}

export function mealOptions(
  candidates: PlanCandidate[],
  targets: Targets,
  mealIndex: number,
  mode: FestivalMode | null,
): PlannedMeal[] {
  const share = SHARES[mealIndex];
  const supports = [
    ...new Map(
      MACROS.flatMap((key) =>
        [
          ...[...candidates]
            .sort(
              (left, right) =>
                right[key] / Math.max(1, right.pricePer100g) -
                left[key] / Math.max(1, left.pricePer100g),
            )
            .slice(0, 5),
          ...[...candidates]
            .filter((candidate) => candidate.caloriesKcal > 0)
            .sort(
              (left, right) =>
                right[key] / right.caloriesKcal - left[key] / left.caloriesKcal,
            )
            .slice(0, 3),
        ].map((candidate) => [candidate.id, candidate] as const),
      ),
    ).values(),
  ];
  const meals: PlannedMeal[] = [];
  for (const main of candidates.filter(
    (candidate) => candidate.caloriesKcal > 50 && candidate.fatG < 45,
  )) {
    const foods = [main, ...supports.filter((food) => food.id !== main.id)];
    const constraints: Record<string, { min?: number; max?: number }> = {};
    for (const key of MACROS)
      constraints[key] = {
        min: targets[key] * share * (key === 'caloriesKcal' ? 1 : 0.96),
        max: targets[key] * share * 1.04,
      };
    constraints.weight = { max: 7 };
    const variables: Record<string, Record<string, number>> = {};
    foods.forEach((food, index) => {
      const variable = `food${index}`;
      constraints[variable] = {
        min:
          index === 0
            ? Math.max(
                0.5,
                (targets.caloriesKcal * share * 0.45) / main.caloriesKcal,
              )
            : 0,
        max: index === 0 ? 2.5 : 3,
      };
      variables[variable] = {
        cost: food.pricePer100g + 0.01,
        weight: 1,
        [variable]: 1,
        ...Object.fromEntries(MACROS.map((key) => [key, food[key]])),
      };
    });
    const solution = SolutionSchema.parse(
      solver.Solve({ optimize: 'cost', opType: 'min', constraints, variables }),
    );
    if (!solution.feasible) continue;
    const amounts = foods
      .map((food, index) => ({
        food,
        factor: Number(solution[`food${index}`] ?? 0),
      }))
      .filter((entry) => entry.factor > 0.001);
    const totals = Object.fromEntries(
      MACROS.map((key) => [
        key,
        amounts.reduce((sum, entry) => sum + entry.food[key] * entry.factor, 0),
      ]),
    ) as Targets;
    meals.push({
      ...totals,
      mainId: main.id,
      name: main.name,
      nameHi: main.nameHi,
      nameMr: main.nameMr,
      mealType: TYPES[mealIndex],
      label:
        mode === 'RAMADAN'
          ? ['Sehri', 'Iftar', 'Evening snack', 'Evening dinner'][mealIndex]
          : TYPES[mealIndex],
      costInr: amounts.reduce(
        (sum, entry) => sum + entry.food.pricePer100g * entry.factor,
        0,
      ),
      items: amounts.map(({ food, factor }) => ({
        foodId: food.foodId,
        recipeId: food.recipeId,
        name: food.name,
        nameHi: food.nameHi,
        nameMr: food.nameMr,
        grams: factor * 100,
        priceInr: food.pricePer100g * factor,
        standardPriceInr:
          (food.pricePer100g * (food.servingGrams ?? 100)) / 100,
        servingGrams: food.servingGrams ?? 100,
        ownPrice: food.ownPrice ?? false,
        ingredients: food.ingredients.map((ingredient) => ({
          name: ingredient.name,
          grams: ingredient.grams * factor,
        })),
      })),
    });
  }
  return meals;
}

export function generateWeeklyPlan(
  candidates: PlanCandidate[],
  targets: Targets,
  budgetInr: number,
  weekStart: string,
  mode: FestivalMode | null,
  dayRules?: PlanDayRules[],
): WeeklyPlan {
  const defaultRule = { candidates, targets, mode };
  const rules = dayRules ?? Array.from({ length: 7 }, () => defaultRule);
  if (rules.length !== 7) throw new Error('A plan needs seven days.');
  const cached = new Map<PlanDayRules, PlannedMeal[][]>();
  const options = rules.map((rule) => {
    let meals = cached.get(rule);
    if (!meals) {
      meals = TYPES.map((_, index) =>
        mealOptions(rule.candidates, rule.targets, index, rule.mode),
      );
      cached.set(rule, meals);
    }
    return meals;
  });
  const constraints: Record<string, { equal?: number; max?: number }> = {
    budget: { max: budgetInr },
  };
  const variables: Record<string, Record<string, number>> = {};
  const integers: Record<string, boolean> = {};
  options.forEach((dayOptions, day) =>
    dayOptions.forEach((meals, slot) => {
      constraints[`day${day}slot${slot}`] = { equal: 1 };
      meals.forEach((meal, index) => {
        constraints[`main${meal.mainId}`] = { max: 2 };
        const key = `day${day}slot${slot}meal${index}`;
        variables[key] = {
          cost: meal.costInr + index * 0.00001,
          budget: meal.costInr,
          [`day${day}slot${slot}`]: 1,
          [`main${meal.mainId}`]: 1,
        };
        integers[key] = true;
      });
    }),
  );
  const solution = SolutionSchema.parse(
    solver.Solve({
      optimize: 'cost',
      opType: 'min',
      constraints,
      variables,
      ints: integers,
      options: { timeout: 5000 },
    }),
  );
  if (!solution.feasible)
    throw new Error(
      'No safe plan fits all targets, variety and budget with the available foods. Increase your budget or review food prices; targets were not lowered.',
    );
  const days = options.map((dayOptions, day) =>
    dayOptions.map((meals, slot) =>
      meals.find(
        (_, index) =>
          Number(solution[`day${day}slot${slot}meal${index}`] ?? 0) > 0.5,
      )!,
    ),
  );
  const costInr = days.flat().reduce((sum, meal) => sum + meal.costInr, 0);
  if (
    days.some((day) => day.some((meal) => !meal)) ||
    costInr > budgetInr + 0.001
  )
    throw new Error(
      'The planner could not finish a valid week. Please try again.',
    );
  return {
    weekStart,
    budgetInr,
    costInr,
    mode,
    targets,
    dayModes: rules.map((rule) => rule.mode),
    dayTargets: rules.map((rule) => rule.targets),
    days,
    grocery: combineGroceries(days.flat()),
  };
}
