import { PrismaClient } from '@prisma/client';
import { config } from 'dotenv';
import path from 'node:path';
import { localDateOf } from '@poshan/shared';
import { toDbDate } from '../src/common/local-date';

config({ path: path.resolve(process.cwd(), '.env'), quiet: true });

type WhichRound = {
  metric: 'calories' | 'protein';
  left: { calories: number; protein: number };
  right: { calories: number; protein: number };
};

export async function getWhichRound(
  sessionId: string,
  index: number,
): Promise<WhichRound> {
  const prisma = new PrismaClient();
  try {
    const session = await prisma.khelSession.findUnique({
      where: { id: sessionId },
      select: { payload: true },
    });
    if (
      !session ||
      typeof session.payload !== 'object' ||
      session.payload === null ||
      !('rounds' in session.payload)
    ) {
      throw new Error('Which Has More session payload is missing');
    }
    const rounds = (session.payload as { rounds: WhichRound[] }).rounds;
    const round = rounds[index];
    if (!round) throw new Error(`Which Has More round ${index} is missing`);
    return round;
  } finally {
    await prisma.$disconnect();
  }
}

export async function finishAdventureForTest(
  adventureId: string,
): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const now = Date.now();
    await prisma.buddyAdventure.update({
      where: { id: adventureId },
      data: {
        startedAt: new Date(now - 4 * 60 * 60 * 1000),
        returnsAt: new Date(now - 1),
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

export async function expireThaliForTest(sessionId: string): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await prisma.khelSession.update({
      where: { id: sessionId },
      data: { createdAt: new Date(Date.now() - 61_000) },
    });
  } finally {
    await prisma.$disconnect();
  }
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function mondayOf(date: string): string {
  const day = new Date(`${date}T12:00:00.000Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

export async function prepareParivaarQuestForTest(
  parivaarId: string,
  userIds: string[],
): Promise<{ weekStart: string; originalTargetDays: number }> {
  const prisma = new PrismaClient();
  try {
    const group = await prisma.parivaar.findUniqueOrThrow({
      where: { id: parivaarId },
      select: {
        owner: { select: { profile: { select: { timezone: true } } } },
      },
    });
    const today = localDateOf(
      new Date(),
      group.owner.profile?.timezone ?? 'Asia/Kolkata',
    );
    const weekStart = mondayOf(today);
    const elapsedDays =
      Math.floor(
        (Date.parse(`${today}T00:00:00Z`) -
          Date.parse(`${weekStart}T00:00:00Z`)) /
          86400000,
      ) + 1;
    const targetDays = Math.min(2, elapsedDays);
    const template = await prisma.teamQuestTemplate.findUniqueOrThrow({
      where: { code: 'breakfast-five-days' },
      select: { targetDays: true },
    });
    const quest = await prisma.parivaarWeeklyQuest.findUniqueOrThrow({
      where: {
        parivaarId_weekStart: {
          parivaarId,
          weekStart: toDbDate(weekStart),
        },
      },
      select: { id: true },
    });
    await prisma.teamQuestTemplate.update({
      where: { code: 'breakfast-five-days' },
      data: { targetDays },
    });
    await prisma.parivaarWeeklyQuest.update({
      where: { id: quest.id },
      data: { questCode: 'breakfast-five-days', completedAt: null },
    });
    for (const userId of userIds) {
      for (let index = 0; index < targetDays; index += 1) {
        const date = addDays(weekStart, index);
        await prisma.mealLog.create({
          data: {
            userId,
            mealType: 'BREAKFAST',
            loggedAt: new Date(`${date}T15:00:00.000Z`),
            localDate: toDbDate(date),
            notes: 'C4a team quest e2e fixture',
            items: {
              create: {
                nameSnapshot: 'C4a test breakfast',
                quantity: 1,
                unitName: 'piece',
                gramsTotal: 50,
                energyKcal: 100,
                proteinG: 5,
                carbsG: 15,
                fatG: 2,
              },
            },
          },
        });
      }
    }
    return { weekStart, originalTargetDays: template.targetDays };
  } finally {
    await prisma.$disconnect();
  }
}

export async function getParivaarQuestRewardSummary(
  parivaarId: string,
  weekStart: string,
): Promise<{ count: number; amount: number; xp: number; userIds: string[] }> {
  const prisma = new PrismaClient();
  try {
    const quest = await prisma.parivaarWeeklyQuest.findUniqueOrThrow({
      where: {
        parivaarId_weekStart: { parivaarId, weekStart: toDbDate(weekStart) },
      },
      select: { id: true },
    });
    const rows = await prisma.coinLedger.findMany({
      where: { eventKey: `parivaar-team-quest:${quest.id}` },
      select: { userId: true, amount: true, xpEarned: true },
    });
    return {
      count: rows.length,
      amount: rows.reduce((sum, row) => sum + row.amount, 0),
      xp: rows.reduce((sum, row) => sum + row.xpEarned, 0),
      userIds: rows.map((row) => row.userId),
    };
  } finally {
    await prisma.$disconnect();
  }
}

export async function restoreParivaarQuestTestFixture(
  userIds: string[],
  originalTargetDays: number,
): Promise<void> {
  const prisma = new PrismaClient();
  try {
    await prisma.mealLog.deleteMany({
      where: {
        userId: { in: userIds },
        notes: 'C4a team quest e2e fixture',
      },
    });
    await prisma.teamQuestTemplate.update({
      where: { code: 'breakfast-five-days' },
      data: { targetDays: originalTargetDays },
    });
  } finally {
    await prisma.$disconnect();
  }
}

export async function seedKhelScoresForTest(userId: string): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const profile = await prisma.userProfile.findUnique({
      where: { userId },
      select: { timezone: true },
    });
    const today = localDateOf(new Date(), profile?.timezone ?? 'Asia/Kolkata');
    const thisMonday = mondayOf(today);
    const lastSunday = addDays(thisMonday, -1);
    const existing = await prisma.khelSession.findFirst({
      where: { userId, dailyKey: { startsWith: 'c4a-highscore:' } },
      select: { id: true },
    });
    if (existing) return;
    for (const [key, date, score] of [
      ['current', today, 7],
      ['previous', lastSunday, 99],
    ] as const) {
      await prisma.khelSession.create({
        data: {
          userId,
          kind: 'PUZZLE',
          localDate: toDbDate(date),
          dailyKey: `c4a-highscore:${key}:${userId}`,
          payload: {},
          score,
          completedAt: new Date(`${date}T15:00:00.000Z`),
        },
      });
    }
  } finally {
    await prisma.$disconnect();
  }
}
