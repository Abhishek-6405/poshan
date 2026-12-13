import type { MealWriteOperation, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EngagementService } from '../engagement/engagement.service';
import { RecipesService } from '../recipes/recipes.service';
import { MealsService } from './meals.service';
import type { MealTextParser } from './parser/meal-text-parser.interface';
import type { MealWriteInput } from './meal-write-request';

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
    deletedAt: null as Date | null,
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

describe('MealsService keyed writes', () => {
  const key = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const otherKey = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const otherUser = '66666666-6666-4666-8666-666666666666';
  const loggedAt = '2026-12-11T18:25:00.000Z';
  const target = '2026-12-11';
  const headers = { key, intendedDay: target };
  const input: MealWriteInput = {
    operation: 'CREATE',
    body: {
      mealType: 'LUNCH',
      loggedAt,
      items: [{ quickAdd: true, energyKcal: 235, proteinG: 10, carbsG: 20, fatG: 5 }],
    },
  };
  const copy: MealWriteInput = {
    operation: 'LOG_AGAIN',
    body: { sourceMealLogId: MEAL_ID, loggedAt },
  };

  function setup() {
    const receipts = new Map<string, MealWriteOperation>();
    const meals = new Map<string, ReturnType<typeof mealRow>>();
    const keyFor = ({ userId, key }: { userId: string; key: string }) => `${userId}/${key}`;
    const source = jest.fn().mockResolvedValue(mealRow());
    const profile = jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata', katoriSize: 'MEDIUM' });
    const recipe = jest.fn().mockResolvedValue({
      name: 'Dosa', perServing: { grams: 100, energyKcal: 160, proteinG: 10, carbsG: 21, fatG: 4 },
    });
    const engagement = { recordActivity: jest.fn().mockResolvedValue({ xpGained: 10 }) };
    const txCreate = jest.fn(({ data }: { data: Prisma.MealLogUncheckedCreateInput }) => {
      const items = data.items?.create;
      const row = mealRow({
        ...data,
        id: `00000000-0000-4000-8000-${String(txCreate.mock.calls.length).padStart(12, '0')}`,
        items: (Array.isArray(items) ? items : [items]).map((item) => itemRow({ ...item })),
      });
      return row;
    });
    const rootCreate = jest.fn();
    const findDay = jest.fn(async ({ where }: {
      where: { userId: string; localDate: Date };
    }) => [...meals.values()].filter(
      row => row.userId === where.userId && row.localDate.getTime() === where.localDate.getTime() && !row.deletedAt,
    ));
    let previousTransaction = Promise.resolve();
    const claim = jest.fn();
    const link = jest.fn();
    type Claim = Omit<MealWriteOperation, 'mealId' | 'createdAt'>;
    type Where = { userId_key: { userId: string; key: string } };
    const findReceipt = jest.fn(async ({ where }: { where: Where }) =>
      receipts.get(keyFor(where.userId_key)) ?? null,
    );
    const txLookups = {
      userProfile: { findUnique: profile },
      food: { findMany: jest.fn() },
      recipe: { findFirst: jest.fn() },
    };
    const transaction = jest.fn((work: (tx: unknown) => Promise<unknown>) => {
      // Serialize claims in the mock and publish writes only when the callback succeeds.
      const pending = previousTransaction.then(async () => {
        let pendingReceipt: MealWriteOperation | undefined;
        let pendingMeal: ReturnType<typeof mealRow> | undefined;
        const result = await work({
          ...txLookups,
          mealWriteOperation: {
            createMany: ({ data, skipDuplicates }: { data: Claim; skipDuplicates: boolean }) => {
              claim({ data, skipDuplicates });
              if (receipts.has(keyFor(data))) return { count: 0 };
              pendingReceipt = { ...data, mealId: null, createdAt: new Date() };
              return { count: 1 };
            },
            update: ({ where, data }: { where: Where; data: { mealId: string } }) => {
              link({ where, data });
              if (!pendingReceipt) throw new Error('Link called without a claim');
              pendingReceipt.mealId = data.mealId;
              return pendingReceipt;
            },
          },
          mealLog: {
            findFirst: source,
            create: (args: { data: Prisma.MealLogUncheckedCreateInput }) => {
              pendingMeal = txCreate(args);
              return pendingMeal;
            },
          },
        });
        if (pendingReceipt) receipts.set(keyFor(pendingReceipt), pendingReceipt);
        if (pendingMeal) meals.set(pendingMeal.id, pendingMeal);
        return result;
      });
      previousTransaction = pending.then(() => undefined, () => undefined);
      return pending;
    });
    const prisma = {
      $transaction: transaction,
      userProfile: { findUnique: profile },
      mealWriteOperation: { findUnique: findReceipt },
      mealLog: { findMany: findDay, create: rootCreate },
      dayStatus: { findUnique: jest.fn().mockResolvedValue(null) },
      macroTarget: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    return {
      service: new MealsService(prisma as unknown as PrismaService, { forLogging: recipe } as unknown as RecipesService,
        { parse: jest.fn() }, engagement as unknown as EngagementService),
      engagement, meals, receipts, profile, source, recipe, txCreate, claim, link,
      transaction, txLookups, findDay, findReceipt, rootCreate,
    };
  }

  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date('2026-12-11T18:29:00.000Z')));
  afterEach(() => jest.useRealTimers());

  it('persists a current-day create, snapshot, and receipt together, then evaluates rewards once', async () => {
    const f = setup();
    const result = await f.service.writeKeyed(USER_ID, input, headers);
    expect(result).toMatchObject({ status: 'created', body: {
      day: { date: target, totals: { energyKcal: 235 } }, rewards: { xpGained: 10 },
    } });
    expect(f.claim).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
    expect(f.txCreate).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ isBackfilled: false, loggedAt: new Date(loggedAt) }),
    }));
    expect(f.link).toHaveBeenCalledTimes(1);
    expect([...f.receipts.values()][0]).toMatchObject({ userId: USER_ID, mealId: result.body.meal?.id, operation: 'CREATE' });
    expect(f.rootCreate).not.toHaveBeenCalled();
    expect(f.engagement.recordActivity).toHaveBeenCalledWith(USER_ID, target, new Date());
  });

  it('arbitrates concurrent matching requests and allows identical meals under another key', async () => {
    const f = setup();
    const [first, second] = await Promise.all([
      f.service.writeKeyed(USER_ID, input, headers),
      f.service.writeKeyed(USER_ID, input, headers),
    ]);
    expect([first.status, second.status]).toEqual(['created', 'replayed']);
    expect(first.body.meal?.id).toBe(second.body.meal?.id);
    expect(second.body).not.toHaveProperty('rewards');
    expect(f.claim).toHaveBeenCalledTimes(2);
    expect(f.txCreate).toHaveBeenCalledTimes(1);
    expect(f.engagement.recordActivity).toHaveBeenCalledTimes(1);
    await f.service.writeKeyed(USER_ID, input, { ...headers, key: otherKey });
    expect(f.meals.size).toBe(2);
  });

  it('returns conflicts for concurrent or later drift in payload or endpoint', async () => {
    const f = setup();
    const changed: MealWriteInput = { ...input, body: { ...input.body, mealType: 'SNACK' } };
    const [first, second] = await Promise.allSettled([
      f.service.writeKeyed(USER_ID, input, headers),
      f.service.writeKeyed(USER_ID, changed, headers),
    ]);
    expect(first.status).toBe('fulfilled');
    expect(second).toMatchObject({ status: 'rejected', reason: {
      status: 409, response: { code: 'MEAL_IDEMPOTENCY_CONFLICT' },
    } });
    await expect(f.service.writeKeyed(USER_ID, copy, headers)).rejects.toMatchObject({
      status: 409, response: { code: 'MEAL_IDEMPOTENCY_CONFLICT' },
    });
    expect(f.txCreate).toHaveBeenCalledTimes(1);
    expect(f.source).not.toHaveBeenCalled();
  });

  it('scopes the receipt and the returned diary to the authenticated account', async () => {
    const f = setup();
    const a = await f.service.writeKeyed(USER_ID, input, headers);
    const b = await f.service.writeKeyed(otherUser, input, headers);
    expect(b.status).toBe('created');
    expect(b.body.meal?.id).not.toBe(a.body.meal?.id);
    expect(b.body.day.meals.map(meal => meal.id)).toEqual([b.body.meal?.id]);
    expect(f.receipts.size).toBe(2);
  });

  it('keeps the frozen date and skips engagement if the first request arrives after midnight', async () => {
    jest.setSystemTime(new Date('2026-12-11T18:31:00Z'));
    const f = setup();
    const first = await f.service.writeKeyed(USER_ID, input, headers);
    const replay = await f.service.writeKeyed(USER_ID, input, headers);
    expect(first.body.meal).toMatchObject({ localDate: target, isBackfilled: true, loggedAt });
    expect(replay.body.day).toMatchObject({ date: target, totals: { energyKcal: 235 } });
    expect(replay.body).not.toHaveProperty('rewards');
    expect(f.engagement.recordActivity).not.toHaveBeenCalled();
  });

  it('rejects a changed intended day or a future day before committing', async () => {
    const f = setup();
    await expect(f.service.writeKeyed(USER_ID, input, { ...headers, intendedDay: '2026-12-12' }))
      .rejects.toMatchObject({ status: 409, response: { code: 'MEAL_LOGGING_DATE_CHANGED' } });
    await expect(f.service.writeKeyed(USER_ID, {
      ...input, body: { ...input.body, loggedAt: '2026-12-12T12:00:00Z' },
    }, { key })).rejects.toMatchObject({ status: 400 });
    expect(f.receipts.size).toBe(0);
    expect(f.meals.size).toBe(0);
    expect(f.txCreate).not.toHaveBeenCalled();
  });

  it('copies owned source snapshots once and replays after source deletion and timezone change', async () => {
    const f = setup();
    const first = await f.service.writeKeyed(USER_ID, copy, headers);
    expect(first.body.meal).toMatchObject({ mealType: 'LUNCH', totals: { energyKcal: 238 } });
    expect(f.source).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: USER_ID, id: MEAL_ID, deletedAt: null },
    }));
    f.source.mockResolvedValue(null);
    f.profile.mockResolvedValue({ timezone: 'Asia/Tokyo' });
    jest.setSystemTime(new Date('2026-12-12T01:00:00Z'));
    const replay = await f.service.writeKeyed(USER_ID, copy, headers);
    expect(replay).toMatchObject({ status: 'replayed', body: {
      meal: { id: first.body.meal?.id, localDate: target },
      day: { date: target, timezone: 'Asia/Tokyo' },
    } });
    expect(f.source).toHaveBeenCalledTimes(1);
    expect(f.engagement.recordActivity).toHaveBeenCalledTimes(1);
  });

  it('resolves recipes through the transaction and replays the saved snapshot after recipe change', async () => {
    const f = setup();
    const recipeInput: MealWriteInput = {
      ...input, body: { ...input.body, items: [{ recipeId: FOOD_ID, servings: 1 }] },
    };
    const first = await f.service.writeKeyed(USER_ID, recipeInput, headers);
    expect(f.recipe).toHaveBeenCalledWith(USER_ID, FOOD_ID, expect.objectContaining(f.txLookups));
    expect(first.body.meal?.items[0].name).toBe('Dosa');
    f.recipe.mockRejectedValue(new Error('Recipe changed or removed'));
    const replay = await f.service.writeKeyed(USER_ID, recipeInput, headers);
    expect(replay.body.meal).toEqual(first.body.meal);
    expect(f.recipe).toHaveBeenCalledTimes(1);
  });

  it('replays edited entries, soft deletion and hard-delete tombstones with current totals', async () => {
    const f = setup();
    const first = await f.service.writeKeyed(USER_ID, input, headers);
    const id = first.body.meal!.id;
    const row = f.meals.get(id)!;
    row.items[0].energyKcal = 300;
    const edited = await f.service.writeKeyed(USER_ID, input, headers);
    expect(edited.body.meal?.totals.energyKcal).toBe(300);
    expect(edited.body.day.totals.energyKcal).toBe(300);
    f.meals.set(id, { ...row, deletedAt: new Date() });
    const soft = await f.service.writeKeyed(USER_ID, input, headers);
    expect(soft.body).toMatchObject({ meal: null, day: { date: target, totals: { energyKcal: 0 } } });
    f.meals.delete(id);
    // Simulate the approved ON DELETE SET NULL action.
    [...f.receipts.values()][0].mealId = null;
    const hard = await f.service.writeKeyed(USER_ID, input, headers);
    expect(hard).toEqual(soft);
    expect(f.receipts.size).toBe(1);
    expect(f.txCreate).toHaveBeenCalledTimes(1);
    expect(f.engagement.recordActivity).toHaveBeenCalledTimes(1);
  });

  it('rolls back a claimed operation on an unrelated unique failure and allows the same key to retry', async () => {
    const f = setup();
    const unrelated = Object.assign(new Error('Unrelated constraint'), { code: 'P2002' });
    f.link.mockImplementationOnce(() => { throw unrelated; });
    await expect(f.service.writeKeyed(USER_ID, input, headers)).rejects.toBe(unrelated);
    expect(f.receipts.size).toBe(0);
    expect(f.meals.size).toBe(0);
    expect(f.engagement.recordActivity).not.toHaveBeenCalled();
    await expect(f.service.writeKeyed(USER_ID, input, headers)).resolves.toMatchObject({ status: 'created' });
  });

  it.each(['summary', 'rewards', 'discarded response'])('replays after a post-commit %s failure', async (step) => {
    const f = setup();
    if (step === 'summary') f.findDay.mockRejectedValueOnce(new Error('Summary failed'));
    if (step === 'rewards') f.engagement.recordActivity.mockRejectedValueOnce(new Error('Reward step failed'));
    const first = f.service.writeKeyed(USER_ID, input, headers);
    if (step === 'discarded response') await first;
    else await expect(first).rejects.toThrow();
    const replay = await f.service.writeKeyed(USER_ID, input, headers);
    expect(replay).toMatchObject({ status: 'replayed', body: { meal: { localDate: target } } });
    expect(replay.body).not.toHaveProperty('rewards');
    expect(f.receipts.size).toBe(1);
    expect(f.txCreate).toHaveBeenCalledTimes(1);
    expect(f.engagement.recordActivity).toHaveBeenCalledTimes(step === 'summary' ? 0 : 1);
  });

  it('fails without unkeyed fallback if the lost claim has no readable winner', async () => {
    const f = setup();
    f.transaction.mockResolvedValueOnce(null);
    await expect(f.service.writeKeyed(USER_ID, input, headers)).rejects.toMatchObject({ status: 503 });
    expect(f.findReceipt).toHaveBeenCalledTimes(2);
    expect(f.rootCreate).not.toHaveBeenCalled();
    expect(f.txCreate).not.toHaveBeenCalled();
  });
});
