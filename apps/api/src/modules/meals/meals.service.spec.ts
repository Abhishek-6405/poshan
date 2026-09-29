import { PrismaService } from '../../prisma/prisma.service';
import { EngagementService } from '../engagement/engagement.service';
import { RecipesService } from '../recipes/recipes.service';
import { MealsService } from './meals.service';
import type { MealTextParser } from './parser/meal-text-parser.interface';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const MEAL_ID = '22222222-2222-2222-2222-222222222222';
const FOOD_ID = '33333333-3333-3333-3333-333333333333';

function itemRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '44444444-4444-4444-4444-444444444444',
    mealLogId: MEAL_ID,
    foodId: FOOD_ID,
    recipeId: null,
    nameSnapshot: 'Roti',
    quantity: 2,
    unitName: 'piece',
    gramsTotal: 80,
    energyKcal: 237.6,
    proteinG: 7.6,
    carbsG: 40.8,
    fatG: 4.4,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function mealRow(overrides: Record<string, unknown> = {}) {
  return {
    id: MEAL_ID,
    userId: USER_ID,
    mealType: 'LUNCH',
    loggedAt: new Date('2026-09-20T07:00:00.000Z'),
    localDate: new Date('2026-09-20T00:00:00.000Z'),
    notes: null,
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [itemRow()],
    ...overrides,
  };
}

describe('MealsService', () => {
  const prisma = {
    userProfile: { findUnique: jest.fn() },
    mealLog: {
      create: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    macroTarget: { findFirst: jest.fn() },
    food: { findMany: jest.fn() },
    dayStatus: { findUnique: jest.fn() },
  };
  const recipes = { forLogging: jest.fn() };
  const parser: MealTextParser = { parse: jest.fn() };
  const engagement = { recordActivity: jest.fn() };
  let service: MealsService;

  type CreatedMeal = {
    mealType: string;
    localDate: Date;
    items: { create: Record<string, unknown>[] };
  };
  const createdData = (): CreatedMeal =>
    (prisma.mealLog.create.mock.calls[0] as [{ data: CreatedMeal }])[0].data;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.userProfile.findUnique.mockResolvedValue({
      timezone: 'Asia/Kolkata',
    });
    prisma.mealLog.findMany.mockResolvedValue([]);
    prisma.macroTarget.findFirst.mockResolvedValue({
      caloriesKcal: 1800,
      proteinG: 100,
      carbsG: 200,
      fatG: 60,
    });
    prisma.mealLog.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve(
          mealRow({
            ...data,
            id: '55555555-5555-5555-5555-555555555555',
            items: (
              data.items as { create: Record<string, unknown>[] }
            ).create.map((i) => itemRow(i)),
          }),
        ),
    );
    service = new MealsService(
      prisma as unknown as PrismaService,
      recipes as unknown as RecipesService,
      parser,
      engagement as unknown as EngagementService,
    );
  });

  it('"log again" copies the original snapshot, not the current food values', async () => {
    prisma.mealLog.findFirst.mockResolvedValue(mealRow());

    await service.logAgain(USER_ID, { sourceMealLogId: MEAL_ID });

    const created = createdData();
    expect(created.items.create).toEqual([
      {
        foodId: FOOD_ID,
        recipeId: null,
        nameSnapshot: 'Roti',
        quantity: 2,
        unitName: 'piece',
        gramsTotal: 80,
        energyKcal: 237.6,
        proteinG: 7.6,
        carbsG: 40.8,
        fatG: 4.4,
      },
    ]);
    expect(created.mealType).toBe('LUNCH');
    // Never re-reads food nutrition for a copy.
    expect(prisma.food.findMany).not.toHaveBeenCalled();
  });

  it('a meal logged at 11:30 pm IST is saved on that same day', async () => {
    prisma.food.findMany.mockResolvedValue([
      {
        id: FOOD_ID,
        nameEn: 'Roti',
        brand: null,
        nutrients: { energyKcal: 297, proteinG: 9.5, carbsG: 51, fatG: 5.5 },
        servingUnits: [{ name: 'piece', gramsPerUnit: 40 }],
      },
    ]);

    const result = await service.create(USER_ID, {
      mealType: 'DINNER',
      loggedAt: '2026-09-28T23:30:00+05:30',
      items: [{ foodId: FOOD_ID, quantity: 2, unitName: 'piece' }],
    });

    const created = createdData();
    expect(created.localDate.toISOString()).toBe('2026-09-28T00:00:00.000Z');
    expect(result.day.date).toBe('2026-09-28');
    expect(created.items.create[0]).toEqual(
      expect.objectContaining({ gramsTotal: 80 }),
    );
    expect(created.items.create[0]?.energyKcal).toBeCloseTo(237.6);
  });

  it('day summary returns totals, targets and remaining', async () => {
    prisma.mealLog.findMany.mockResolvedValue([mealRow()]);
    const day = await service.getDay(USER_ID, '2026-09-20');
    expect(day.totals.energyKcal).toBe(238);
    expect(day.targets).toEqual({
      caloriesKcal: 1800,
      proteinG: 100,
      carbsG: 200,
      fatG: 60,
    });
    expect(day.remaining).toEqual({
      caloriesKcal: 1562,
      proteinG: 92,
      carbsG: 159,
      fatG: 56,
    });
  });

  it('rejects a unit the food does not have', async () => {
    prisma.food.findMany.mockResolvedValue([
      {
        id: FOOD_ID,
        nameEn: 'Roti',
        brand: null,
        nutrients: { energyKcal: 297, proteinG: 9.5, carbsG: 51, fatG: 5.5 },
        servingUnits: [{ name: 'piece', gramsPerUnit: 40 }],
      },
    ]);
    await expect(
      service.create(USER_ID, {
        mealType: 'LUNCH',
        items: [{ foodId: FOOD_ID, quantity: 1, unitName: 'glass' }],
      }),
    ).rejects.toThrow('"glass" is not a unit for Roti');
  });

  it('logs a recipe by servings (1.5)', async () => {
    recipes.forLogging.mockResolvedValue({
      name: "Mom's rajma",
      perServing: {
        grams: 200,
        energyKcal: 280,
        proteinG: 17,
        carbsG: 36,
        fatG: 7,
      },
    });
    await service.create(USER_ID, {
      mealType: 'DINNER',
      items: [{ recipeId: MEAL_ID, servings: 1.5 }],
    });
    expect(createdData().items.create[0]).toEqual(
      expect.objectContaining({
        nameSnapshot: "Mom's rajma",
        quantity: 1.5,
        unitName: 'serving',
        gramsTotal: 300,
        energyKcal: 420,
      }),
    );
  });
});
