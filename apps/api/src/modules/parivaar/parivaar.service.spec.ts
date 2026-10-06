import { NotFoundException } from '@nestjs/common';
import {
  canCreateParivaar,
  canJoinParivaar,
  canSendParivaarCheer,
  calculateFoodStory,
  DAILY_PARIVAAR_CHEER_LIMIT,
  FamilyHighScoresSchema,
  isTeamQuestComplete,
  isValidParivaarInviteCode,
  MAX_PARIVAAR_MEMBERS,
  MAX_PARIVAARS_PER_USER,
  ParivaarMemberSchema,
  SendParivaarCheerSchema,
  PARIVAAR_CHEERS,
} from '@poshan/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ParivaarService } from './parivaar.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const GROUP_ID = '22222222-2222-4222-8222-222222222222';

function memberView() {
  return {
    userId: USER_ID,
    displayName: 'Asha',
    buddyName: 'Mango ji',
    buddyType: 'MANGO',
    currentStreak: 4,
    checkInDays: 3,
    checkInTicks: [true, false, true, true, false, false, false],
    questTicks: [true, false, true, true, false, false, false],
  };
}

describe('Parivaar privacy and limits', () => {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: USER_ID }]),
    parivaarMember: {
      count: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    parivaar: { create: jest.fn(), findUnique: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn(
      async (work: (client: typeof tx) => Promise<unknown>) => work(tx),
    ),
    parivaar: { findFirst: jest.fn() },
    mealLog: { findMany: jest.fn() },
  };
  let service: ParivaarService;

  beforeEach(() => {
    jest.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ id: USER_ID }]);
    prisma.parivaar.findFirst.mockResolvedValue(null);
    service = new ParivaarService(prisma as unknown as PrismaService);
  });

  it('never lets a non-member fetch another Parivaar or its private activity', async () => {
    await expect(service.getGroup(USER_ID, GROUP_ID)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.mealLog.findMany).not.toHaveBeenCalled();
  });

  it('rejects health fields from the Parivaar member response contract', () => {
    expect(() =>
      ParivaarMemberSchema.parse({
        ...memberView(),
        weightKg: 62,
        calories: 1800,
        macros: { proteinG: 90 },
        foodsEaten: ['Paneer'],
      }),
    ).toThrow();
  });

  it('enforces the three-group membership cap when creating a group', async () => {
    tx.parivaarMember.count.mockResolvedValue(MAX_PARIVAARS_PER_USER);
    await expect(service.create(USER_ID, { name: 'Friends' })).rejects.toThrow(
      'up to 3 Parivaars',
    );
    expect(tx.parivaar.create).not.toHaveBeenCalled();
  });

  it('enforces eight-member groups and validates invite codes', () => {
    expect(canJoinParivaar(MAX_PARIVAAR_MEMBERS - 1)).toBe(true);
    expect(canJoinParivaar(MAX_PARIVAAR_MEMBERS)).toBe(false);
    expect(canCreateParivaar(MAX_PARIVAARS_PER_USER - 1)).toBe(true);
    expect(canCreateParivaar(MAX_PARIVAARS_PER_USER)).toBe(false);
    expect(isValidParivaarInviteCode('A1B2C3D4E5F6')).toBe(true);
    expect(isValidParivaarInviteCode('bad code')).toBe(false);
  });

  it('allows only fixed cheers and enforces the daily cheer cap', () => {
    expect(PARIVAAR_CHEERS.map((cheer) => cheer.code)).toEqual([
      'YOU_GOT_THIS',
      'PROUD_OF_YOU',
      'HERE_FOR_YOU',
      'LOVELY_CHECK_IN',
    ]);
    expect(canSendParivaarCheer(DAILY_PARIVAAR_CHEER_LIMIT - 1)).toBe(true);
    expect(canSendParivaarCheer(DAILY_PARIVAAR_CHEER_LIMIT)).toBe(false);
    expect(
      SendParivaarCheerSchema.safeParse({
        toUserId: '33333333-3333-4333-8333-333333333333',
        kind: 'PROUD_OF_YOU',
        text: 'a custom message',
      }).success,
    ).toBe(false);
  });

  it('completes a team quest only when every member reaches the tick target', () => {
    expect(
      isTeamQuestComplete(
        [
          [true, true, true, true, true, false, false],
          [true, true, true, true, true, false, false],
        ],
        5,
      ),
    ).toBe(true);
    expect(
      isTeamQuestComplete(
        [
          [true, true, true, true, true, false, false],
          [true, true, true, false, false, false, false],
        ],
        5,
      ),
    ).toBe(false);
  });

  it('calculates a Food Story from food variety, protein, favourites and game scores only', () => {
    const story = calculateFoodStory({
      period: 'month',
      periodLabel: 'September 2026',
      foods: [
        { name: 'Paneer', proteinG: 18 },
        { name: 'poha', proteinG: 6 },
        { name: 'Paneer', proteinG: 12 },
        { name: 'poha', proteinG: 4 },
        { name: 'poha', proteinG: 3 },
      ],
      longestStreakDays: 12,
      completedKhelScores: [1, 0, 5],
      buddyName: 'Mango ji',
      buddyStageName: 'Sunny Mango',
    });
    expect(story).toMatchObject({
      differentFoods: 2,
      topProteinFood: 'Paneer',
      favouriteMeal: 'poha',
      longestStreakDays: 12,
      khelWins: 2,
    });
    expect(() =>
      FamilyHighScoresSchema.parse({
        scores: [
          {
            groupName: 'Friends',
            memberName: 'Asha',
            gameName: 'Puzzle',
            score: 1,
            calories: 900,
          },
        ],
      }),
    ).toThrow();
  });
});
