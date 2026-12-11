import type { PrismaService } from '../../prisma/prisma.service';
import type { EngagementService } from '../engagement/engagement.service';
import { WeightService } from './weight.service';

describe('WeightService reward eligibility', () => {
  const prisma = {
    userProfile: { findUnique: jest.fn() },
    weightLog: { create: jest.fn(), findMany: jest.fn() },
  };
  const engagement = { recordActivity: jest.fn() };
  const service = new WeightService(
    prisma as unknown as PrismaService,
    engagement as unknown as EngagementService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-09T18:15:01Z'));
    prisma.userProfile.findUnique.mockResolvedValue({ timezone: 'Asia/Kathmandu' });
    prisma.weightLog.create.mockImplementation(async ({ data }) => ({ id: 'entry', ...data }));
    prisma.weightLog.findMany.mockImplementation(async () => [await prisma.weightLog.create.mock.results[0].value]);
  });

  afterEach(() => jest.useRealTimers());

  it('saves a historical measurement in history and trend without evaluating any activity rewards', async () => {
    const result = await service.create('user', { weightKg: 70, loggedAt: '2026-12-09T18:14:59Z' });
    expect(result.weightLog).toMatchObject({ localDate: '2026-12-09', weightKg: 70 });
    expect(result.trendWeightKg).toBe(70);
    const history = await service.list('user', { from: '2026-12-09', to: '2026-12-09' });
    expect(history.logs).toEqual([result.weightLog]);
    expect(history.trend).toEqual([{ date: '2026-12-09', weightKg: 70, trendKg: 70 }]);
    expect(result.rewards).toBeUndefined();
    expect(engagement.recordActivity).not.toHaveBeenCalled();
  });

  it('keeps current-day reward evaluation at local midnight', async () => {
    const rewards = { xpGained: 5 };
    engagement.recordActivity.mockResolvedValue(rewards);
    const result = await service.create('user', { weightKg: 70 });
    expect(result.weightLog.localDate).toBe('2026-12-10');
    expect(result.rewards).toEqual(rewards);
    expect(engagement.recordActivity).toHaveBeenCalledWith('user', '2026-12-10', new Date());
  });
});
