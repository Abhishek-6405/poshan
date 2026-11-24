import { Logger } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import { MetabolismService } from '../metabolism/metabolism.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { UsersService } from './users.service';

const userId = 'user';
const dateOfBirth = new Date('1990-01-01T00:00:00Z');

function setup(timezone: string, hasEstimate = true) {
  const profile = {
    timezone,
    dateOfBirth,
    heightCm: 165,
    sex: 'FEMALE',
    activityLevel: 'MODERATE',
  };
  const user = {
    profile,
    consentHealthAt: new Date(),
    doctorSupervised: false,
    weightLogs: [{ weightKg: 60, localDate: new Date('2026-11-20') }],
  };
  let committed = false;
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue(user),
      update: jest.fn().mockResolvedValue(user),
    },
    userProfile: { upsert: jest.fn().mockResolvedValue(profile) },
    weightLog: { create: jest.fn() },
    companionDefault: { findUnique: jest.fn() },
    companionState: { upsert: jest.fn().mockResolvedValue({}) },
    goal: {
      updateMany: jest.fn(),
      create: jest.fn(({ data }) => ({ ...data, id: 'new-goal', endedAt: null })),
    },
    macroTarget: {
      upsert: jest.fn(({ create }) => ({ ...create, id: 'target' })),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    tdeeEstimate: {
      findUnique: jest.fn(() => {
        expect(committed).toBe(true);
        return hasEstimate ? { id: 'estimate' } : null;
      }),
      upsert: jest.fn(({ create }) => create),
    },
    mealLog: { findMany: jest.fn().mockResolvedValue([]) },
    dayStatus: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (callback: unknown): Promise<unknown> => {
      if (typeof callback !== 'function') return Promise.all(callback as unknown[]);
      const result: unknown = await callback(prisma);
      committed = true;
      return result;
    }),
  };
  const db = prisma as unknown as PrismaService;
  const users = new UsersService(db);
  return { prisma, users, onboarding: new OnboardingService(db, users), user };
}

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it.each([
  ['Asia/Kolkata', '2026-11-22T18:29:59Z', '2026-11-16'],
  ['Asia/Kolkata', '2026-11-22T18:30:00Z', '2026-11-23'],
  ['Asia/Kolkata', '2026-11-23T00:00:00Z', '2026-11-23'],
  ['', '2026-11-22T18:30:00Z', '2026-11-23'],
  ['America/Los_Angeles', '2026-11-23T07:59:59Z', '2026-11-16'],
  ['America/Los_Angeles', '2026-11-23T08:00:00Z', '2026-11-23'],
])('writes the local Monday in %s at %s', async (timezone, now, monday) => {
  jest.useFakeTimers().setSystemTime(new Date(now));
  const { users, prisma } = setup(timezone, false);
  const result = await users.createGoal(userId, { type: 'MAINTENANCE' });
  expect(result.initialMacroTarget.weekStartDate).toBe(`${monday}T00:00:00.000Z`);
  expect(prisma.tdeeEstimate.findUnique).toHaveBeenCalledWith({
    where: {
      userId_weekStartDate: { userId, weekStartDate: new Date(monday) },
    },
    select: { id: true },
  });
  expect(prisma.tdeeEstimate.upsert).not.toHaveBeenCalled();
});

it('updates both rows for the captured week after the goal commits', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-11-22T18:30:00Z'));
  const { users, prisma, user } = setup('Asia/Kolkata');
  prisma.goal.create.mockImplementation(({ data }) => {
    jest.setSystemTime(new Date('2026-11-30T18:30:00Z'));
    const goal = { ...data, id: 'new-goal', endedAt: null };
    prisma.user.findUnique.mockResolvedValue({ ...user, goals: [goal] });
    return goal;
  });
  const result = await users.createGoal(userId, { type: 'MUSCLE_GAIN' });
  const [estimateWrite] = prisma.tdeeEstimate.upsert.mock.calls[0];
  const [targetWrite] = prisma.macroTarget.upsert.mock.calls[1];
  expect(estimateWrite.where).toEqual(targetWrite.where);
  expect(estimateWrite.create.weekStartDate).toEqual(new Date('2026-11-23'));
  expect(estimateWrite.update.explanation).toBe(targetWrite.update.explanation);
  expect(result.goal.type).toBe('MUSCLE_GAIN');
  expect(result.initialMacroTarget.explanation).toBe(result.plan.explanation);
});

it.each(['throws', 'missing prerequisites'])(
  'keeps the committed initial target when recalculation %s',
  async (failure) => {
    const { users, prisma } = setup('Asia/Kolkata');
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const recalculate = jest.spyOn(MetabolismService.prototype, 'recalculate');
    if (failure === 'throws') recalculate.mockRejectedValue(new Error('unavailable'));
    else recalculate.mockResolvedValue(null);

    const result = await users.createGoal(userId, { type: 'MAINTENANCE' });
    expect(recalculate).toHaveBeenCalledTimes(1);
    expect(result.initialMacroTarget.explanation).toBe(result.plan.explanation);
    expect(prisma.macroTarget.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.tdeeEstimate.upsert).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  },
);

it('uses the onboarding profile timezone for both the initial write and refresh', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-11-23T07:59:59Z'));
  const { prisma, onboarding } = setup('America/Los_Angeles');
  const recalculate = jest.spyOn(MetabolismService.prototype, 'recalculate')
    .mockResolvedValue(null);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  const result = await onboarding.complete(userId, {
    consentHealth: true,
    displayName: 'Test',
    dateOfBirth: '1990-01-01',
    heightCm: 165,
    sex: 'FEMALE',
    weightKg: 60,
    activityLevel: 'MODERATE',
    dietType: 'VEGETARIAN',
    goalType: 'MAINTENANCE',
    language: 'EN',
    gentleMode: false,
    buddyType: 'SANTRA',
    buddyName: 'Test',
  });
  expect(result.macroTarget.weekStartDate).toBe('2026-11-16T00:00:00.000Z');
  expect(recalculate).toHaveBeenCalledWith(userId, '2026-11-22');
  expect(prisma.macroTarget.upsert).toHaveBeenCalledTimes(1);
});
