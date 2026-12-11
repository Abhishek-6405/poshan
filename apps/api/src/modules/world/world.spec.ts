import {
  WORLD_RULES,
  adventureReturn,
  cappedReward,
  canPurchase,
  coinBalance,
  comparisonWinner,
  puzzleOrdinal,
  questProgress,
  scoreThali,
  thaliMission,
  whichScore,
  type QuestFacts,
  type WorldState,
} from '@poshan/shared';
import { WorldService } from './world.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('WorldService backfill eligibility', () => {
  it('excludes a backfill on the current local date from coins and every meal-based quest', async () => {
    const now = new Date('2026-12-09T20:00:00Z');
    const meal = {
      id: 'current', isBackfilled: false, mealType: 'LUNCH',
      items: [{ proteinG: 20, food: { id: 'food', vegetableColors: ['GREEN'] } }],
    };
    const backfill = {
      ...meal, id: 'backfill', isBackfilled: true, mealType: 'DINNER',
      items: [{ proteinG: 90, food: { id: 'other', vegetableColors: ['RED'] } }],
    };
    const metrics = ['MEALS', 'MAIN_MEALS', 'PROTEIN', 'COLORS', 'VARIETY', 'WATER'];
    const quests = metrics.map((metric) => ({
      id: metric, questId: metric, target: metric === 'WATER' ? 500 : 100,
      completedAt: null, quest: { metric, coinReward: 10, xpReward: 0 },
    }));
    const completedAt = new Date('2026-12-09T19:00:00Z');
    const completed = { ...quests[0], id: 'earned', target: 2, completedAt };
    const tx = {
      userProfile: { findUnique: jest.fn().mockResolvedValue({ dietType: 'NON_VEGETARIAN' }) },
      mealLog: { findMany: jest.fn().mockImplementation(async ({ where }) =>
        [meal, backfill].filter((row) => where.isBackfilled === undefined || row.isBackfilled === where.isBackfilled)) },
      coinLedger: { count: jest.fn().mockResolvedValue(0) },
      macroTarget: { findFirst: jest.fn().mockResolvedValue(null) },
      quest: { findMany: jest.fn().mockResolvedValue(metrics.map((metric) =>
        ({ id: metric, metric, dietTypes: ['NON_VEGETARIAN'] }))) },
      userQuest: { findMany: jest.fn().mockResolvedValueOnce(quests).mockResolvedValueOnce([...quests, completed]), update: jest.fn() },
      waterLog: { findMany: jest.fn().mockResolvedValue([{ loggedAt: now, amountMl: 250 }]) },
      buddyAdventure: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new WorldService({ userProfile: {
      findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kathmandu' }),
    } } as unknown as PrismaService);
    jest.spyOn(service, 'withUser').mockImplementation(async (_userId, work) => work(tx as never));
    const earn = jest.spyOn(service, 'earn').mockImplementation(async (_tx, _user, _date, key) => key !== 'quest:earned');
    await service.sync('user', now);
    expect(tx.mealLog.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ localDate: new Date('2026-12-10T00:00:00Z'), isBackfilled: false }),
    }));
    expect(earn.mock.calls.filter((call) => call[5] === 'MEAL').map((call) => call.slice(2, 5)))
      .toEqual([['2026-12-10', 'meal:current', 10]]);
    expect(tx.userQuest.update.mock.calls.map(([{ where, data }]) => [where.id, data.progress]))
      .toEqual([['MEALS', 1], ['MAIN_MEALS', 1], ['PROTEIN', 20], ['COLORS', 1], ['VARIETY', 1], ['WATER', 250], ['earned', 2]]);
    expect(tx.userQuest.update).toHaveBeenCalledWith({ where: { id: 'earned' }, data: { progress: 2, completedAt } });
  });
});

describe('Coin ledger and server limits', () => {
  it('balances every earn and spend', () =>
    expect(coinBalance([{ amount: 10 }, { amount: 20 }, { amount: -25 }])).toBe(
      5,
    ));
  it('caps meal coins at 3 and game coins at 5 completions', () => {
    expect(cappedReward(2, WORLD_RULES.mealDailyCap, 10)).toBe(10);
    expect(cappedReward(3, WORLD_RULES.mealDailyCap, 10)).toBe(0);
    expect(cappedReward(4, WORLD_RULES.rewardedGames, 100)).toBe(100);
    expect(cappedReward(5, WORLD_RULES.rewardedGames, 100)).toBe(0);
  });
  it('requires sufficient balance and rejects owned or invalid purchases', () => {
    expect(canPurchase(60, 60, false)).toBe(true);
    expect(canPurchase(59, 60, false)).toBe(false);
    expect(canPurchase(100, 60, true)).toBe(false);
    expect(canPurchase(100, -5, false)).toBe(false);
  });
  it('never debits for an unaffordable server purchase', async () => {
    const tx = {
      buddyShopItem: {
        findUnique: jest.fn().mockResolvedValue({ id: 'item', price: 60 }),
      },
      buddyInventory: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      coinLedger: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 10 } }),
        create: jest.fn(),
      },
    };
    const service = new WorldService({} as PrismaService);
    jest.spyOn(service, 'context').mockResolvedValue({
      date: '2026-10-05',
      timezone: 'Asia/Kolkata',
      now: new Date(),
    });
    jest
      .spyOn(service, 'withUser')
      .mockImplementation(async (_id, work) => work(tx as never));
    await expect(service.buy('user', 'item')).rejects.toThrow(
      'Not enough coins',
    );
    expect(tx.coinLedger.create).not.toHaveBeenCalled();
    expect(tx.buddyInventory.create).not.toHaveBeenCalled();
  });
  it('records each reward event only once', async () => {
    const tx = {
      coinLedger: {
        findUnique: jest.fn().mockResolvedValue({ id: 'existing' }),
        create: jest.fn(),
      },
    };
    expect(
      await new WorldService({} as PrismaService).earn(
        tx as never,
        'user',
        '2026-10-05',
        'quest:1',
        20,
        'QUEST',
      ),
    ).toBe(false);
    expect(tx.coinLedger.create).not.toHaveBeenCalled();
  });
});
describe('Quest progress', () => {
  const facts: QuestFacts = {
    meals: 2,
    mainMeals: 2,
    protein: 70,
    waterMl: 1500,
    colors: 3,
    foods: 4,
  };
  it('uses real day totals and caps progress at the target', () => {
    expect(questProgress('MEALS', 1, facts)).toBe(1);
    expect(questProgress('PROTEIN', 100, facts)).toBe(70);
    expect(questProgress('WATER', 2000, facts)).toBe(1500);
    expect(questProgress('COLORS', 3, facts)).toBe(3);
    expect(questProgress('MAIN_MEALS', 3, facts)).toBe(2);
    expect(questProgress('VARIETY', 3, facts)).toBe(3);
  });
});
describe('Adventure timing', () => {
  const start = new Date('2026-10-05T09:00:00Z');
  it('takes three hours and a meal shortens it by fifteen minutes', () => {
    expect(adventureReturn(start, 0).toISOString()).toBe(
      '2026-10-05T12:00:00.000Z',
    );
    expect(adventureReturn(start, 1).toISOString()).toBe(
      '2026-10-05T11:45:00.000Z',
    );
  });
  it('never shortens beyond one hour', () =>
    expect(adventureReturn(start, 100).toISOString()).toBe(
      '2026-10-05T11:00:00.000Z',
    ));
  it('rejects a second adventure on the same local day', async () => {
    const tx = {
      buddyAdventure: {
        findUnique: jest.fn().mockResolvedValue({ id: 'existing' }),
      },
    };
    const service = new WorldService({} as PrismaService);
    const context = {
      date: '2026-10-05',
      timezone: 'Asia/Kolkata',
      now: start,
    };
    jest.spyOn(service, 'context').mockResolvedValue(context);
    jest
      .spyOn(service, 'withUser')
      .mockImplementation(async (_id, work) => work(tx as never));
    await expect(service.startAdventure('user')).rejects.toThrow(
      'already went exploring today',
    );
  });
  it('collects a ready postcard and its recipe exactly once', async () => {
    const adventure = {
      id: 'trip',
      collectedAt: null as Date | null,
      returnsAt: new Date('2020-01-01'),
      postcard: {
        recipe: {
          name: 'Rajma rice bowl',
          servings: 2,
          ingredients: [
            { slug: 'rajma', quantity: 1, unitName: 'katori' },
            { slug: 'steamed-rice', quantity: 1, unitName: 'katori' },
          ],
        },
      },
    };
    const tx = {
      buddyAdventure: {
        findFirst: jest
          .fn()
          .mockImplementation(() => Promise.resolve(adventure)),
        update: jest.fn().mockImplementation(() => {
          adventure.collectedAt = new Date();
          return Promise.resolve(adventure);
        }),
      },
      food: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'food',
          servingUnits: [{ name: 'katori', gramsPerUnit: 150 }],
        }),
      },
      recipe: {
        create: jest.fn((input: { data: { userId: string; notes: string } }) =>
          Promise.resolve({ id: input.data.userId }),
        ),
      },
    };
    const service = new WorldService({} as PrismaService);
    jest.spyOn(service, 'sync').mockResolvedValue(undefined);
    jest.spyOn(service, 'state').mockResolvedValue({} as WorldState);
    jest
      .spyOn(service, 'withUser')
      .mockImplementation(async (_id, work) => work(tx as never));
    await service.collectAdventure('user', 'trip');
    await service.collectAdventure('user', 'trip');
    expect(tx.recipe.create).toHaveBeenCalledTimes(1);
    expect(tx.buddyAdventure.update).toHaveBeenCalledTimes(1);
    expect(tx.recipe.create.mock.calls[0][0].data.userId).toBe('user');
    expect(tx.recipe.create.mock.calls[0][0].data.notes).toBe('Postcard:trip');
  });
});
describe('Puzzle rotation and game scoring', () => {
  it('changes at local midnight, not UTC midnight', () => {
    const before = new Date('2026-10-05T18:29:00Z'),
      after = new Date('2026-10-05T18:31:00Z');
    expect(puzzleOrdinal(before, 'Asia/Kolkata', 30)).not.toBe(
      puzzleOrdinal(after, 'Asia/Kolkata', 30),
    );
    expect(puzzleOrdinal(before, 'UTC', 30)).toBe(
      puzzleOrdinal(after, 'UTC', 30),
    );
  });
  it('is the same for everyone with the same local date', () =>
    expect(
      puzzleOrdinal(new Date('2026-10-05T12:00:00Z'), 'Asia/Kolkata', 30),
    ).toBe(
      puzzleOrdinal(new Date('2026-10-05T12:00:00Z'), 'Europe/London', 30),
    ));
  it('scores exact choices and handles about-equal portions', () => {
    expect(comparisonWinner(100, 90)).toBe(0);
    expect(comparisonWinner(90, 100)).toBe(1);
    expect(comparisonWinner(100, 100.2)).toBe(2);
    expect(
      whichScore([
        { choice: 0, winner: 0 },
        { choice: 1, winner: 0 },
        { choice: 2, winner: 2 },
      ]),
    ).toBe(2);
  });
});
describe('Balanced thali missions', () => {
  it('uses about a third of the user’s targets and never a starvation mission', () => {
    const target = { caloriesKcal: 1890, proteinG: 136, carbsG: 202, fatG: 60 };
    const mission = thaliMission(target);
    expect(mission.minCalories).toBeGreaterThanOrEqual(350);
    expect(mission.maxCalories).toBeGreaterThan(600);
    expect(mission.proteinMin).toBeGreaterThanOrEqual(15);
    expect(mission.carbsMin).toBe(30);
    expect(mission.fatMin).toBe(8);
    expect(
      thaliMission({ ...target, caloriesKcal: 500 }).minCalories,
    ).toBeGreaterThanOrEqual(350);
  });
  it('gives no reward for under-fuelled plates, missing vegetables or missing macros', () => {
    const mission = thaliMission({
      caloriesKcal: 1800,
      proteinG: 100,
      carbsG: 200,
      fatG: 60,
    });
    const plate = {
      grams: 400,
      energyKcal: 600,
      proteinG: 30,
      carbsG: 60,
      fatG: 15,
    };
    expect(scoreThali(plate, mission, 4, true)).toBe(30);
    expect(scoreThali({ ...plate, energyKcal: 100 }, mission, 4, true)).toBe(0);
    expect(scoreThali(plate, mission, 4, false)).toBe(0);
    expect(scoreThali({ ...plate, fatG: 0 }, mission, 4, true)).toBe(0);
    expect(scoreThali(plate, mission, 1, true)).toBe(0);
  });
});
