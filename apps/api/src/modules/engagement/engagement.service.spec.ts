import type { PrismaService } from '../../prisma/prisma.service';
import type { WorldService } from '../world/world.service';
import { EngagementService } from './engagement.service';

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
