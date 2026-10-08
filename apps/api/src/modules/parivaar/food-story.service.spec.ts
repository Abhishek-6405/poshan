import { PrismaService } from '../../prisma/prisma.service';
import { FoodStoryService } from './food-story.service';

type MealItem = { nameSnapshot: string; proteinG: number };
type DateWindowQuery = { where: { localDate: { gte: Date; lte: Date } } };
const MEALS: { date: string; items: MealItem[] }[] = [
  {
    date: '2026-08-20',
    items: [{ nameSnapshot: 'Outside window', proteinG: 99 }],
  },
  { date: '2026-09-28', items: [{ nameSnapshot: 'Paneer', proteinG: 18 }] },
  { date: '2026-09-29', items: [{ nameSnapshot: 'Poha', proteinG: 6 }] },
  { date: '2026-09-30', items: [{ nameSnapshot: 'Paneer', proteinG: 12 }] },
  { date: '2026-10-01', items: [{ nameSnapshot: 'Poha', proteinG: 4 }] },
  { date: '2026-10-02', items: [{ nameSnapshot: 'Poha', proteinG: 3 }] },
  { date: '2026-10-04', items: [{ nameSnapshot: 'Dosa', proteinG: 7 }] },
  {
    date: '2026-10-05',
    items: [{ nameSnapshot: 'Outside window', proteinG: 99 }],
  },
];
const GAMES = [
  { date: '2026-08-31', score: 99 },
  { date: '2026-09-20', score: 3 },
  { date: '2026-09-29', score: 1 },
  { date: '2026-09-30', score: 5 },
  { date: '2026-10-02', score: 0 },
  { date: '2026-10-05', score: 9 },
];
const queriedMealWindows: DateWindowQuery['where']['localDate'][] = [];
const queriedGameWindows: DateWindowQuery['where']['localDate'][] = [];

function dbDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

describe('FoodStoryService', () => {
  const prisma = {
    userProfile: {
      findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Kolkata' }),
    },
    mealLog: {
      findMany: jest.fn().mockImplementation((args: DateWindowQuery) => {
        queriedMealWindows.push(args.where.localDate);
        return Promise.resolve(
          MEALS.filter(
            (meal) =>
              meal.date >= dbDate(args.where.localDate.gte) &&
              meal.date <= dbDate(args.where.localDate.lte),
          ).map((meal) => ({ items: meal.items.map((item) => ({ ...item })) })),
        );
      }),
    },
    streak: {
      findFirst: jest.fn().mockResolvedValue({ longestCount: 12 }),
    },
    khelSession: {
      findMany: jest.fn().mockImplementation((args: DateWindowQuery) => {
        queriedGameWindows.push(args.where.localDate);
        return Promise.resolve(
          GAMES.filter(
            (game) =>
              game.date >= dbDate(args.where.localDate.gte) &&
              game.date <= dbDate(args.where.localDate.lte),
          ).map(({ score }) => ({ score })),
        );
      }),
    },
    companionState: {
      findUnique: jest.fn().mockResolvedValue({ buddyName: 'Mango ji' }),
    },
    xpEvent: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { xp: 50 } }),
    },
    coinLedger: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { xpEarned: 10 } }),
    },
  };
  let service: FoodStoryService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-06T10:00:00.000Z'));
    jest.clearAllMocks();
    queriedMealWindows.length = 0;
    queriedGameWindows.length = 0;
    service = new FoodStoryService(prisma as unknown as PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('calculates the prior complete week and excludes adjacent days', async () => {
    const story = await service.get(
      '11111111-1111-4111-8111-111111111111',
      'week',
    );
    expect(story).toMatchObject({
      period: 'week',
      differentFoods: 3,
      topProteinFood: 'Paneer',
      favouriteMeal: 'Poha',
      longestStreakDays: 12,
      khelWins: 2,
      buddyStageName: 'Sunny Mango ji',
    });
    const bounds = queriedMealWindows[0];
    expect(dbDate(bounds.gte)).toBe('2026-09-28');
    expect(dbDate(bounds.lte)).toBe('2026-10-04');
    const gameBounds = queriedGameWindows[0];
    expect(dbDate(gameBounds.gte)).toBe('2026-09-28');
    expect(dbDate(gameBounds.lte)).toBe('2026-10-04');
  });

  it('calculates the prior calendar month without current-month meals', async () => {
    const story = await service.get(
      '11111111-1111-4111-8111-111111111111',
      'month',
    );
    expect(story).toMatchObject({
      period: 'month',
      periodLabel: 'September 2026',
      differentFoods: 2,
      topProteinFood: 'Paneer',
      favouriteMeal: 'Paneer',
      khelWins: 3,
    });
    const bounds = queriedMealWindows[0];
    expect(dbDate(bounds.gte)).toBe('2026-09-01');
    expect(dbDate(bounds.lte)).toBe('2026-09-30');
    const gameBounds = queriedGameWindows[0];
    expect(dbDate(gameBounds.gte)).toBe('2026-09-01');
    expect(dbDate(gameBounds.lte)).toBe('2026-09-30');
  });
  it('opens an explicitly selected completed historical week and rejects future periods', async () => {
    await service.get(
      '11111111-1111-4111-8111-111111111111',
      'week',
      '2026-09-21',
    );
    expect(dbDate(queriedMealWindows[0].gte)).toBe('2026-09-21');
    expect(dbDate(queriedMealWindows[0].lte)).toBe('2026-09-27');
    await expect(
      service.get('11111111-1111-4111-8111-111111111111', 'week', '2026-10-12'),
    ).rejects.toThrow('not complete');
    await expect(
      service.get(
        '11111111-1111-4111-8111-111111111111',
        'month',
        '2026-09-15',
      ),
    ).rejects.toThrow('valid story period');
  });
});
