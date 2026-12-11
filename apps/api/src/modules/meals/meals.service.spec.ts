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
    isBackfilled: false,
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
    $transaction: jest.fn(),
  };
  const recipes = { forLogging: jest.fn() };
  const parser: MealTextParser = { parse: jest.fn() };
  const engagement = { recordActivity: jest.fn() };
  let service: MealsService;

  type CreatedMeal = {
    mealType: string;
    localDate: Date;
    isBackfilled: boolean;
    items: {
      create: {
        nameSnapshot: string;
        gramsTotal: number;
        energyKcal: number;
        fatG: number;
      }[];
    };
  };
  const createdData = (): CreatedMeal =>
    (prisma.mealLog.create.mock.calls[0] as [{ data: CreatedMeal }])[0].data;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.userProfile.findUnique.mockResolvedValue({
      timezone: 'Asia/Kolkata',
    });
    prisma.mealLog.findMany.mockResolvedValue([]);
    prisma.$transaction.mockImplementation(
      (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          mealLogItem: {
            update: jest.fn(),
            deleteMany: jest.fn(),
            count: jest.fn().mockResolvedValue(1),
          },
          mealLog: { update: jest.fn() },
        }),
    );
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

  it('logs Quick add directly as an immutable snapshot without a food row', async () => {
    const result = await service.create(USER_ID, {
      mealType: 'SNACK',
      items: [
        {
          quickAdd: true,
          name: 'Afternoon snack',
          energyKcal: 240,
          proteinG: 10,
          carbsG: 30,
          fatG: 9,
        },
      ],
    });
    expect(prisma.food.findMany).not.toHaveBeenCalled();
    expect(createdData().items.create[0]).toMatchObject({
      foodId: null,
      nameSnapshot: 'Afternoon snack',
      isQuickAdd: true,
      energyKcal: 240,
    });
    expect(result.meal?.items[0].isQuickAdd).toBe(true);
  });

  it('stores historical creates on their local day with historical totals and no engagement call', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-09T18:31:00Z'));
    try {
      const today = mealRow({ localDate: new Date('2026-12-10T00:00:00Z') });
      prisma.mealLog.findMany.mockImplementation(async ({ where }) => {
        if (where.localDate.toISOString().startsWith('2026-12-10')) return [today];
        const inserted = await prisma.mealLog.create.mock.results[0]?.value;
        return inserted ? [inserted] : [];
      });
      const before = await service.getDay(USER_ID, '2026-12-10');
      const result = await service.create(USER_ID, {
        mealType: 'BREAKFAST',
        loggedAt: '2026-12-09T07:00:00.000+05:30',
        items: [{ quickAdd: true, energyKcal: 180, proteinG: 8, carbsG: 20, fatG: 6 }],
      });
      expect(createdData().localDate).toEqual(new Date('2026-12-09T00:00:00Z'));
      expect(result.meal).toMatchObject({
        mealType: 'BREAKFAST', localDate: '2026-12-09', isBackfilled: true,
      });
      expect(result.day).toMatchObject({
        date: '2026-12-09',
        totals: { energyKcal: 180, proteinG: 8, carbsG: 20, fatG: 6 },
      });
      expect(await service.getDay(USER_ID, '2026-12-10')).toEqual(before);
      expect(engagement.recordActivity).not.toHaveBeenCalled();
      expect(result.rewards).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });

  it('still evaluates rewards when an explicit timestamp belongs to local today', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-09T18:31:00Z'));
    try {
      const rewards = { xpGained: 10 };
      engagement.recordActivity.mockResolvedValue(rewards);
      const result = await service.create(USER_ID, {
        mealType: 'SNACK',
        loggedAt: new Date().toISOString(),
        items: [{ quickAdd: true, energyKcal: 180, proteinG: 0, carbsG: 0, fatG: 0 }],
      });
      expect(result.meal).toMatchObject({ localDate: '2026-12-10', isBackfilled: false });
      expect(engagement.recordActivity).toHaveBeenCalledWith(USER_ID, '2026-12-10', new Date());
      expect(result.rewards).toEqual(rewards);
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects direct use of another user private food', async () => {
    prisma.food.findMany.mockResolvedValue([
      { id: FOOD_ID, ownerId: 'another-user' },
    ]);
    await expect(
      service.create(USER_ID, {
        mealType: 'LUNCH',
        items: [{ foodId: FOOD_ID, quantity: 1, unitName: 'piece' }],
      }),
    ).rejects.toThrow('Food not found');
    expect(prisma.mealLog.create).not.toHaveBeenCalled();
  });

  it('copies saved names, icons and nutrition even after a food is changed or deleted', async () => {
    prisma.mealLog.findFirst.mockResolvedValue(
      mealRow({
        items: [
          itemRow({
            nameSnapshot: 'Original snack',
            iconSnapshot: 'apple',
            energyKcal: 150,
          }),
        ],
      }),
    );
    await service.logAgain(USER_ID, { sourceMealLogId: MEAL_ID });
    expect(createdData().items.create[0]).toMatchObject({
      nameSnapshot: 'Original snack',
      iconSnapshot: 'apple',
      energyKcal: 150,
    });
    expect(prisma.food.findMany).not.toHaveBeenCalled();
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

  it('stores photo oil, voice glass size and butter as server nutrition snapshots', async () => {
    prisma.food.findMany.mockResolvedValue([
      {
        id: FOOD_ID,
        nameEn: 'Roti',
        brand: null,
        nutrients: { energyKcal: 297, proteinG: 9.5, carbsG: 51, fatG: 5.5 },
        servingUnits: [{ name: 'piece', gramsPerUnit: 40 }],
      },
      {
        id: '33333333-3333-3333-3333-333333333334',
        nameEn: 'Lassi',
        brand: null,
        nutrients: { energyKcal: 75, proteinG: 2.8, carbsG: 12, fatG: 2 },
        servingUnits: [
          { name: 'glass', gramsPerUnit: 250 },
          { name: 'ml', gramsPerUnit: 1 },
        ],
      },
    ]);

    await service.create(USER_ID, {
      mealType: 'LUNCH',
      cookingOilGrams: 10,
      items: [
        {
          foodId: FOOD_ID,
          quantity: 2,
          unitName: 'piece',
          addedFatGrams: 5,
        },
        {
          foodId: '33333333-3333-3333-3333-333333333334',
          quantity: 1,
          unitName: 'glass',
          glassSizeMl: 150,
        },
      ],
    });

    const createdItems = createdData().items.create;
    expect(createdItems.map((item) => item.nameSnapshot)).toEqual([
      'Roti',
      'Lassi',
      'Cooking oil / ghee',
    ]);
    expect(createdItems[0]?.gramsTotal).toBe(85);
    expect(createdItems[0]?.energyKcal).toBeCloseTo(282.6);
    expect(createdItems[0]?.fatG).toBeCloseTo(9.4);
    expect(createdItems[1]?.gramsTotal).toBe(150);
    expect(createdItems[1]?.energyKcal).toBe(112.5);
    expect(createdItems[2]?.gramsTotal).toBe(10);
    expect(createdItems[2]?.energyKcal).toBe(90);
    expect(createdItems[2]?.fatG).toBe(10);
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

  describe('back-filled meals (XP only from real logging)', () => {
    afterEach(() => jest.useRealTimers());
    it('a copy to a past day is flagged and earns no XP', async () => {
      prisma.mealLog.findFirst.mockResolvedValue(mealRow());
      const result = await service.logAgain(USER_ID, {
        sourceMealLogId: MEAL_ID,
        loggedAt: '2026-09-21T07:00:00.000Z',
      });
      expect(createdData().isBackfilled).toBe(true);
      expect(engagement.recordActivity).not.toHaveBeenCalled();
      expect(result.rewards).toBeUndefined();
      // The response tells clients the meal is back-filled.
      expect(result.meal?.isBackfilled).toBe(true);
    });

    it('a copy to today earns XP exactly as before', async () => {
      prisma.mealLog.findFirst.mockResolvedValue(mealRow());
      engagement.recordActivity.mockResolvedValue({ xpGained: 10 });
      const result = await service.logAgain(USER_ID, {
        sourceMealLogId: MEAL_ID,
      });
      expect(createdData().isBackfilled).toBe(false);
      expect(engagement.recordActivity).toHaveBeenCalledTimes(1);
      expect(result.rewards).toEqual({ xpGained: 10 });
      expect(result.meal?.isBackfilled).toBe(false);
    });

    it('rejects a future day before creating anything', async () => {
      prisma.mealLog.findFirst.mockResolvedValue(mealRow());
      const future = new Date(Date.now() + 2 * 86_400_000).toISOString();
      await expect(
        service.logAgain(USER_ID, {
          sourceMealLogId: MEAL_ID,
          loggedAt: future,
        }),
      ).rejects.toThrow('Meals can be logged for today or earlier.');
      expect(prisma.mealLog.create).not.toHaveBeenCalled();
      expect(engagement.recordActivity).not.toHaveBeenCalled();
    });

    it('editing a back-filled meal does not award XP', async () => {
      prisma.mealLog.findFirst.mockResolvedValue(
        mealRow({ isBackfilled: true }),
      );
      prisma.mealLog.findUnique.mockResolvedValue(
        mealRow({ isBackfilled: true }),
      );
      const result = await service.update(USER_ID, MEAL_ID, {
        mealType: 'DINNER',
      });
      expect(engagement.recordActivity).not.toHaveBeenCalled();
      expect(result.rewards).toBeUndefined();
      expect(result.meal).not.toBeNull();
    });

    it('editing an originally on-time meal after local midnight updates nutrition without rewards', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-09-20T18:30:01Z'));
      const original = mealRow();
      const updated = mealRow({
        items: [itemRow({ quantity: 1, gramsTotal: 40, energyKcal: 118.8 })],
      });
      prisma.mealLog.findFirst.mockResolvedValue(original);
      prisma.mealLog.findUnique.mockResolvedValue(updated);
      prisma.mealLog.findMany.mockResolvedValue([updated]);
      const result = await service.update(USER_ID, MEAL_ID, {
        items: [{ id: original.items[0].id, quantity: 1 }],
      });
      expect(result.meal).toMatchObject({ localDate: '2026-09-20', isBackfilled: false });
      expect(result.day).toMatchObject({ date: '2026-09-20', totals: { energyKcal: 119 } });
      expect(result.rewards).toBeUndefined();
      expect(engagement.recordActivity).not.toHaveBeenCalled();
    });

    it('editing a normal meal on its current local day still evaluates rewards', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-09-20T18:29:59Z'));
      prisma.mealLog.findFirst.mockResolvedValue(mealRow());
      prisma.mealLog.findUnique.mockResolvedValue(mealRow());
      engagement.recordActivity.mockResolvedValue({ xpGained: 5 });
      const result = await service.update(USER_ID, MEAL_ID, {
        mealType: 'DINNER',
      });
      expect(engagement.recordActivity).toHaveBeenCalledWith(
        USER_ID,
        '2026-09-20',
        new Date(),
      );
      expect(result.rewards).toEqual({ xpGained: 5 });
    });
  });
});
