import { PrismaClient } from '@prisma/client';
import { config } from 'dotenv';
import path from 'node:path';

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
