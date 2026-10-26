import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import {
  activeFestival,
  hasCompleteFoodMacros,
  addDays,
  ageFromDateOfBirth,
  festivalAllows,
  fastingSafeCalories,
  IngredientSchema,
  InsightsSchema,
  indianRda,
  LifestyleSettingsSchema,
  localDateOf,
  matchesDiet,
  MICRO_KEYS,
  MICRO_LABELS,
  nutrientCoverage,
  PlanSchema,
  combineGroceries,
  type LifestyleSettings,
  type WeeklyPlan,
  type PlannedMeal,
} from '@poshan/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { toDbDate, fromDbDate } from '../../common/local-date';
import { MealsService } from '../meals/meals.service';
import { WorldService } from '../world/world.service';
import {
  generateWeeklyPlan,
  mealOptions,
  pricedServing,
  type PlanCandidate,
  type PlanDayRules,
} from './planner';

const IngredientsSchema = z.array(IngredientSchema);
@Injectable()
export class PlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly meals: MealsService,
    private readonly world: WorldService,
  ) {}

  async context(userId: string) {
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
    });
    if (!profile) throw new NotFoundException('Profile not found.');
    const today = localDateOf(new Date(), profile.timezone);
    const settings = LifestyleSettingsSchema.parse({
      ...profile,
      festivalStart: profile.festivalStart
        ? fromDbDate(profile.festivalStart)
        : null,
      festivalEnd: profile.festivalEnd ? fromDbDate(profile.festivalEnd) : null,
    });
    return { profile, today, settings, mode: activeFestival(settings, today) };
  }
  async settings(userId: string) {
    return (await this.context(userId)).settings;
  }
  async saveSettings(userId: string, input: LifestyleSettings) {
    const settings = LifestyleSettingsSchema.parse(input);
    await this.prisma.userProfile.update({
      where: { userId },
      data: {
        ...settings,
        festivalStart: settings.festivalStart
          ? toDbDate(settings.festivalStart)
          : null,
        festivalEnd: settings.festivalEnd
          ? toDbDate(settings.festivalEnd)
          : null,
      },
    });
    return this.settings(userId);
  }
  async savePrice(userId: string, foodId: string, priceInr: number) {
    const food = await this.prisma.food.findFirst({
      where: {
        id: foodId,
        deletedAt: null,
        OR: [{ ownerId: null }, { ownerId: userId }],
      },
    });
    if (!food) throw new NotFoundException('Food not found.');
    await this.prisma.foodPriceOverride.upsert({
      where: { userId_foodId: { userId, foodId } },
      create: { userId, foodId, priceInr },
      update: { priceInr },
    });
    return { ok: true };
  }
  async catalog(
    userId: string,
    mode = null as ReturnType<typeof activeFestival>,
  ) {
    const { profile } = await this.context(userId);
    const [foods, recipes, prices] = await Promise.all([
      this.prisma.food.findMany({
        where: {
          deletedAt: null,
          OR: [{ ownerId: null }, { ownerId: userId }],
          nutrients: { isNot: null },
          estimatedPriceInr: { not: null },
        },
        include: { nutrients: true, servingUnits: true },
      }),
      this.prisma.recipe.findMany({
        where: { userId, deletedAt: null },
        include: {
          ingredients: {
            include: {
              food: { include: { nutrients: true, servingUnits: true } },
            },
          },
        },
      }),
      this.prisma.foodPriceOverride.findMany({ where: { userId } }),
    ]);
    const allowed = (food: (typeof foods)[number]) =>
      matchesDiet(food, profile.dietType ?? 'NON_VEGETARIAN') &&
      festivalAllows(food.festivalModes, mode);
    const priceById = new Map(
      prices.map((price) => [price.foodId, price.priceInr]),
    );
    const candidates: PlanCandidate[] = foods
      .filter(allowed)
      .flatMap((food) => {
        const nutrients = food.nutrients;
        if (!hasCompleteFoodMacros(nutrients)) return [];
        const servingGrams =
          food.servingUnits.find((unit) => unit.isDefault)?.gramsPerUnit ?? 100;
        const ingredients = IngredientsSchema.safeParse(food.ingredients);
        return [
          {
            id: food.id,
            foodId: food.id,
            recipeId: null,
            name: food.nameEn,
            nameHi: food.nameHi,
            nameMr: food.nameMr,
            caloriesKcal: nutrients.energyKcal,
            proteinG: nutrients.proteinG,
            carbsG: nutrients.carbsG,
            fatG: nutrients.fatG,
            pricePer100g:
              (pricedServing(
                food.estimatedPriceInr ?? 15,
                priceById.get(food.id),
              ) *
                100) /
              servingGrams,
            servingGrams,
            ownPrice: priceById.has(food.id),
            ingredients: ingredients.success
              ? ingredients.data
              : [{ name: `${food.nameEn} (prepared)`, grams: 100 }],
          },
        ];
      });
    for (const recipe of recipes) {
      if (
        !recipe.ingredients.length ||
        !recipe.ingredients.every(
          (entry) =>
            allowed(entry.food) && hasCompleteFoodMacros(entry.food.nutrients),
        )
      )
        continue;
      const totalGrams = recipe.ingredients.reduce(
        (sum, entry) => sum + entry.gramsTotal,
        0,
      );
      if (totalGrams <= 0) continue;
      const sum = (key: 'energyKcal' | 'proteinG' | 'carbsG' | 'fatG') =>
        recipe.ingredients.reduce(
          (total, entry) =>
            total +
            ((entry.food.nutrients?.[key] ?? 0) * entry.gramsTotal) /
              totalGrams,
          0,
        );
      const cost = recipe.ingredients.reduce(
        (total, entry) =>
          total +
          (pricedServing(
            entry.food.estimatedPriceInr ?? 15,
            priceById.get(entry.food.id),
          ) *
            entry.gramsTotal) /
            (entry.food.servingUnits.find((unit) => unit.isDefault)
              ?.gramsPerUnit ?? 100),
        0,
      );
      candidates.push({
        id: recipe.id,
        recipeId: recipe.id,
        foodId: null,
        name: recipe.name,
        caloriesKcal: sum('energyKcal'),
        proteinG: sum('proteinG'),
        carbsG: sum('carbsG'),
        fatG: sum('fatG'),
        pricePer100g: (cost * 100) / totalGrams,
        ingredients: recipe.ingredients.map((entry) => ({
          name: entry.food.nameEn,
          grams: (entry.gramsTotal * 100) / totalGrams,
        })),
      });
    }
    return candidates;
  }
  async generate(userId: string, budgetInr: number) {
    const { profile, today, settings } = await this.context(userId);
    const targets = await this.prisma.macroTarget.findFirst({
      where: { userId, weekStartDate: { lte: toDbDate(today) } },
      orderBy: { weekStartDate: 'desc' },
    });
    if (!targets) throw new BadRequestException('Finish onboarding first.');
    const dayModes = Array.from({ length: 7 }, (_, index) =>
      activeFestival(settings, addDays(today, index)),
    );
    const mode = dayModes.find((value) => value !== null) ?? null;
    const previous = await this.prisma.macroTarget.findFirst({
      where: { userId, weekStartDate: { lt: targets.weekStartDate } },
      orderBy: { weekStartDate: 'desc' },
    });
    const planTargets = {
      caloriesKcal: targets.caloriesKcal,
      proteinG: targets.proteinG,
      carbsG: targets.carbsG,
      fatG: targets.fatG,
    };
    const rulesByMode = new Map<typeof mode, PlanDayRules>();
    for (const dayMode of new Set([null, ...dayModes])) {
      const caloriesKcal = dayMode
        ? fastingSafeCalories(
            targets.caloriesKcal,
            previous?.caloriesKcal ?? null,
            profile.sex,
          )
        : targets.caloriesKcal;
      const factor = caloriesKcal / targets.caloriesKcal;
      rulesByMode.set(dayMode, {
        candidates: await this.catalog(userId, dayMode),
        targets: {
          caloriesKcal,
          proteinG: targets.proteinG * factor,
          carbsG: targets.carbsG * factor,
          fatG: targets.fatG * factor,
        },
        mode: dayMode,
      });
    }
    let plan: WeeklyPlan;
    try {
      plan = generateWeeklyPlan(
        rulesByMode.get(null)!.candidates,
        planTargets,
        budgetInr,
        today,
        mode,
        dayModes.map((dayMode) => rulesByMode.get(dayMode)!),
      );
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'No valid plan found.',
      );
    }
    const row = await this.prisma.mealPlan.create({
      data: {
        userId,
        weekStart: toDbDate(today),
        budgetInr,
        payload: JSON.parse(JSON.stringify(plan)) as object,
      },
    });
    return { ...plan, id: row.id };
  }
  async current(userId: string) {
    const row = await this.prisma.mealPlan.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return row ? { ...PlanSchema.parse(row.payload), id: row.id } : null;
  }
  private async ownedPlan(userId: string, id: string) {
    const row = await this.prisma.mealPlan.findFirst({ where: { userId, id } });
    if (!row) throw new NotFoundException('Plan not found.');
    return { ...PlanSchema.parse(row.payload), id };
  }
  private async persist(userId: string, plan: WeeklyPlan) {
    await this.prisma.mealPlan.updateMany({
      where: { id: plan.id, userId },
      data: { payload: JSON.parse(JSON.stringify(plan)) as object },
    });
    return plan;
  }
  async alternatives(userId: string, id: string, day: number, slot: number) {
    const plan = await this.ownedPlan(userId, id);
    const selected = plan.days[day]?.[slot];
    if (!selected) throw new BadRequestException('Meal not found.');
    const dayMode = plan.dayModes ? plan.dayModes[day] : plan.mode;
    const options = mealOptions(
      await this.catalog(userId, dayMode),
      plan.dayTargets?.[day] ?? plan.targets,
      slot,
      dayMode,
    );
    return options
      .filter(
        (option) =>
          option.mainId !== selected.mainId &&
          plan.costInr - selected.costInr + option.costInr <=
            plan.budgetInr + 0.001 &&
          plan.days.flat().filter((meal) => meal.mainId === option.mainId)
            .length < 2,
      )
      .sort((left, right) => left.costInr - right.costInr)
      .slice(0, 3);
  }
  async swap(
    userId: string,
    id: string,
    day: number,
    slot: number,
    mainId: string,
  ) {
    const plan = await this.ownedPlan(userId, id);
    const replacement = (await this.alternatives(userId, id, day, slot)).find(
      (option) => option.mainId === mainId,
    );
    if (!replacement)
      throw new BadRequestException('Choose a current alternative.');
    plan.days[day][slot] = replacement;
    plan.costInr = plan.days
      .flat()
      .reduce((sum, meal) => sum + meal.costInr, 0);
    plan.grocery = combineGroceries(plan.days.flat());
    return this.persist(userId, plan);
  }
  async grocery(userId: string, id: string, index: number, checked: boolean) {
    const plan = await this.ownedPlan(userId, id);
    if (!plan.grocery[index])
      throw new BadRequestException('Grocery item not found.');
    plan.grocery[index].checked = checked;
    return this.persist(userId, plan);
  }
  async logMeal(userId: string, id: string, day: number, slot: number) {
    const plan = await this.ownedPlan(userId, id);
    const meal: PlannedMeal | undefined = plan.days[day]?.[slot];
    if (!meal) throw new BadRequestException('Meal not found.');
    const items = await Promise.all(
      meal.items.map(async (item) => {
        if (item.foodId)
          return { foodId: item.foodId, quantity: item.grams, unitName: 'g' };
        const recipe = await this.prisma.recipe.findFirst({
          where: { id: item.recipeId ?? '', userId, deletedAt: null },
          include: { ingredients: true },
        });
        if (!recipe) throw new NotFoundException('Recipe not found.');
        const gramsPerServing =
          recipe.ingredients.reduce((sum, entry) => sum + entry.gramsTotal, 0) /
          recipe.servings;
        return { recipeId: recipe.id, servings: item.grams / gramsPerServing };
      }),
    );
    return this.meals.create(userId, { mealType: meal.mealType, items });
  }
  async steps(userId: string, steps: number) {
    const { today } = await this.context(userId);
    await this.prisma.stepLog.upsert({
      where: { userId_localDate: { userId, localDate: toDbDate(today) } },
      create: { userId, localDate: toDbDate(today), steps },
      update: { steps },
    });
    return this.insights(userId);
  }
  async water(userId: string) {
    await this.world.water(userId, 250);
    return this.insights(userId);
  }
  async insights(userId: string) {
    const { profile, today, settings, mode } = await this.context(userId);
    const [step, water, meals] = await Promise.all([
      this.prisma.stepLog.findUnique({
        where: { userId_localDate: { userId, localDate: toDbDate(today) } },
      }),
      this.prisma.waterLog.findMany({
        where: {
          userId,
          loggedAt: {
            gte: new Date(`${addDays(today, -1)}T00:00:00Z`),
            lte: new Date(),
          },
        },
      }),
      this.prisma.mealLog.findMany({
        where: {
          userId,
          deletedAt: null,
          localDate: {
            gte: toDbDate(addDays(today, -6)),
            lte: toDbDate(today),
          },
          loggedAt: { lte: new Date() },
        },
        include: {
          items: {
            include: {
              food: { include: { nutrients: true } },
              recipe: {
                include: {
                  ingredients: {
                    include: { food: { include: { nutrients: true } } },
                  },
                },
              },
            },
          },
        },
      }),
    ]);
    const rda = profile.dateOfBirth
      ? indianRda(ageFromDateOfBirth(profile.dateOfBirth), profile.sex)
      : null;
    const nutrients = MICRO_KEYS.map((key) => {
      const days = Array.from({ length: 7 }, (_, index) => {
        const values = meals
          .filter(
            (meal) => fromDbDate(meal.localDate) === addDays(today, index - 6),
          )
          .flatMap((meal) =>
            meal.items.flatMap((item) => {
              if (item.food) {
                const value = item.food.nutrients?.[key];
                return [
                  value === null || value === undefined
                    ? null
                    : (value * item.gramsTotal) / 100,
                ];
              }
              if (item.recipe) {
                const grams = item.recipe.ingredients.reduce(
                  (sum, entry) => sum + entry.gramsTotal,
                  0,
                );
                return item.recipe.ingredients.map((entry) => {
                  const value = entry.food.nutrients?.[key];
                  return value === null || value === undefined
                    ? null
                    : (value * entry.gramsTotal * item.gramsTotal) /
                        grams /
                        100;
                });
              }
              return [null];
            }),
          );
        return rda
          ? nutrientCoverage(values, rda[key])
          : { percent: null, missing: values.length, known: 0 };
      });
      const known = days.filter((day) => day.percent !== null);
      const percent = known.length
        ? Math.round(
            known.reduce((sum, day) => sum + (day.percent ?? 0), 0) /
              known.length,
          )
        : null;
      const lowAllWeek =
        known.length === 7 &&
        days.every((day) => day.missing === 0 && (day.percent ?? 100) < 70);
      const suggestion =
        mode && mode !== 'RAMADAN'
          ? 'Review suitable fruit, nuts or dairy choices for your fasting tradition.'
          : profile.dietType === 'VEGAN'
            ? 'Consider leafy greens, pulses and appropriately fortified foods.'
            : profile.dietType === 'JAIN'
              ? 'Consider dairy, suitable greens and pulses that fit your tradition.'
              : 'Consider pulses, greens, milk or curd that fit your diet.';
      return {
        key,
        label: MICRO_LABELS[key],
        percent,
        missing: days.reduce((sum, day) => sum + day.missing, 0),
        knownDays: known.length,
        tip: lowAllWeek
          ? `Your logged ${MICRO_LABELS[key]} has stayed below the reference this week. ${suggestion} If it stays low, a doctor can check your levels.`
          : null,
      };
    });
    return InsightsSchema.parse({
      settings,
      steps: step?.steps ?? 0,
      waterGlasses:
        water
          .filter(
            (log) => localDateOf(log.loggedAt, profile.timezone) === today,
          )
          .reduce((sum, log) => sum + log.amountMl, 0) / 250,
      nutrients,
    });
  }
}
