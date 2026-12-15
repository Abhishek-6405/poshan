import type { PrismaService } from '../../prisma/prisma.service';
import type { WorldService } from '../world/world.service';
import { EngagementService } from './engagement.service';

describe('EngagementService activity reward boundary', () => {
  const prisma = {
    userProfile: { findUnique: jest.fn() },
    coinLedger: { aggregate: jest.fn() },
    xpEvent: { aggregate: jest.fn(), createManyAndReturn: jest.fn() },
    companionState: { findUnique: jest.fn(), upsert: jest.fn() },
  };
  const world = { syncLocked: jest.fn(), withUser: jest.fn() };
  const service = new EngagementService(
    prisma as unknown as PrismaService,
    world as unknown as WorldService,
  );
  const facts = jest.spyOn(service, 'dayFacts');
  const streak = jest.spyOn(service, 'streak');

  beforeEach(() => {
    jest.resetAllMocks();
    world.withUser.mockImplementation((_userId, work) => work(prisma));
  });

  it.each([
    [null, '2026-12-09T18:30:01Z', '2026-12-09'],
    ['UTC', '2026-12-10T00:00:01Z', '2026-12-09'],
    ['America/New_York', '2026-03-08T05:00:01Z', '2026-03-07'],
    ['America/New_York', '2026-11-01T04:00:01Z', '2026-10-31'],
    ['Asia/Kathmandu', '2026-12-09T18:15:01Z', '2026-12-09'],
    ['UTC', '2026-12-10T23:59:59Z', '2026-12-11'],
  ])('does not evaluate rewards outside the current local day in %s at %s', async (timezone, instant, activityDay) => {
    prisma.userProfile.findUnique.mockResolvedValue({ timezone });
    expect(await service.recordActivity('user', activityDay, new Date(instant))).toBeUndefined();
    expect(world.syncLocked).not.toHaveBeenCalled();
    expect(prisma.coinLedger.aggregate).not.toHaveBeenCalled();
    expect(prisma.xpEvent.createManyAndReturn).not.toHaveBeenCalled();
    expect(facts).not.toHaveBeenCalled();
    expect(streak).not.toHaveBeenCalled();
    expect(prisma.companionState.upsert).not.toHaveBeenCalled();
  });

  it('keeps current-day XP amounts and deduplication across the repeated DST hour', async () => {
    prisma.userProfile.findUnique.mockResolvedValue({ timezone: 'America/New_York' });
    prisma.coinLedger.aggregate.mockResolvedValue({ _sum: { xpEarned: 0 } });
    prisma.xpEvent.aggregate.mockResolvedValueOnce({ _sum: { xp: 115 } })
      .mockResolvedValue({ _sum: { xp: 150 } });
    prisma.xpEvent.createManyAndReturn.mockResolvedValueOnce([
      { kind: 'ALL_MAIN_MEALS', xp: 15 }, { kind: 'PROTEIN_TARGET', xp: 15 }, { kind: 'WEIGH_IN', xp: 5 },
    ]).mockResolvedValueOnce([]);
    facts.mockResolvedValue({ mealsLogged: 3, loggedMealTypes: ['BREAKFAST', 'LUNCH', 'DINNER'],
      proteinEatenG: 110, proteinTargetG: 100, weighedIn: true });
    streak.mockResolvedValue({ current: 2, longest: 2, freezesAvailable: 0, loggedToday: true,
      comebackToday: false, freezeUsedRecently: false, lastSevenDays: [] });
    const first = new Date('2026-11-01T05:30:00Z');
    expect(await service.recordActivity('user', '2026-11-01', first)).toMatchObject({
      xpGained: 35, levelUp: expect.objectContaining({ stage: 3 }), kinds: expect.arrayContaining(['ALL_MAIN_MEALS', 'PROTEIN_TARGET', 'WEIGH_IN']),
    });
    expect(world.syncLocked).toHaveBeenCalledWith(prisma, 'user', first);
    expect(await service.recordActivity('user', '2026-11-01', new Date('2026-11-01T06:30:00Z')))
      .toMatchObject({ xpGained: 0, kinds: [], levelUp: null });
    expect(prisma.xpEvent.createManyAndReturn).toHaveBeenCalledTimes(2);
    expect(prisma.xpEvent.createManyAndReturn.mock.calls[0][0].data.map((event: { xp: number }) => event.xp).sort())
      .toEqual([10, 15, 15, 5]);
  });
});

describe('EngagementService logging streak', () => {
  const prisma = {
    mealLog: { findMany: jest.fn() },
    streak: { upsert: jest.fn() },
  };
  const world = { sync: jest.fn() };
  const service = new EngagementService(
    prisma as unknown as PrismaService,
    world as unknown as WorldService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('asks only for real (not back-filled) meals and counts their days', async () => {
    // The exclusion lives in the query; the mock returns what the database
    // would after filtering: real-meal days only.
    prisma.mealLog.findMany.mockResolvedValue([
      { localDate: new Date('2026-09-27T00:00:00.000Z') },
      { localDate: new Date('2026-09-28T00:00:00.000Z') },
    ]);
    const state = await service.streak('user-1', '2026-09-28');
    expect(prisma.mealLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isBackfilled: false,
          deletedAt: null,
        }),
      }),
    );
    expect(state.current).toBe(2);
  });

  it('a back-filled-only gap does not join the streak', async () => {
    // 21st-27th had only back-filled meals, so the filtered query omits them
    // and the streak restarts at the real log on the 28th.
    prisma.mealLog.findMany.mockResolvedValue([
      { localDate: new Date('2026-09-20T00:00:00.000Z') },
      { localDate: new Date('2026-09-28T00:00:00.000Z') },
    ]);
    const state = await service.streak('user-1', '2026-09-28');
    expect(state.current).toBe(1);
  });

  it('a day with one real meal still counts when a back-filled meal shares it', async () => {
    // The mixed day keeps its real row in the filtered result, so it counts.
    prisma.mealLog.findMany.mockResolvedValue([
      { localDate: new Date('2026-09-28T00:00:00.000Z') },
    ]);
    const state = await service.streak('user-1', '2026-09-28');
    expect(state.current).toBe(1);
  });
});
