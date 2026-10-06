import { Injectable } from '@nestjs/common';
import {
  calculateFoodStory,
  localDateOf,
  stageForXp,
  FoodStoryPeriodSchema,
  type FoodStoryPeriod,
} from '@poshan/shared';
import { toDbDate } from '../../common/local-date';
import { getUserTimezone } from '../../common/user-timezone';
import { PrismaService } from '../../prisma/prisma.service';

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function mondayOf(date: string): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  return addDays(date, -((value.getUTCDay() + 6) % 7));
}

function previousRange(period: FoodStoryPeriod, today: string) {
  if (period === 'week') {
    const end = addDays(mondayOf(today), -1);
    return { start: addDays(end, -6), end };
  }
  const firstOfThisMonth = new Date(`${today.slice(0, 7)}-01T12:00:00.000Z`);
  firstOfThisMonth.setUTCMonth(firstOfThisMonth.getUTCMonth() - 1);
  const start = firstOfThisMonth.toISOString().slice(0, 10);
  const end = addDays(`${today.slice(0, 7)}-01`, -1);
  return { start, end };
}

function periodLabel(
  period: FoodStoryPeriod,
  start: string,
  end: string,
): string {
  const format = (date: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(
      new Date(`${date}T12:00:00.000Z`),
    );
  if (period === 'month')
    return format(start, { month: 'long', year: 'numeric' });
  return `${format(start, { day: 'numeric', month: 'short' })} – ${format(end, {
    day: 'numeric',
    month: 'short',
  })}`;
}

@Injectable()
export class FoodStoryService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string, rawPeriod: string) {
    const period = FoodStoryPeriodSchema.parse(rawPeriod);
    const timezone = await getUserTimezone(this.prisma, userId);
    const today = localDateOf(new Date(), timezone);
    const range = previousRange(period, today);
    const [meals, streak, scores, companion, xp, questXp] = await Promise.all([
      this.prisma.mealLog.findMany({
        where: {
          userId,
          deletedAt: null,
          localDate: {
            gte: toDbDate(range.start),
            lte: toDbDate(range.end),
          },
        },
        select: {
          items: { select: { nameSnapshot: true, proteinG: true } },
        },
      }),
      this.prisma.streak.findFirst({
        where: { userId, kind: 'logging' },
        select: { longestCount: true },
      }),
      this.prisma.khelSession.findMany({
        where: {
          userId,
          completedAt: { not: null },
          localDate: {
            gte: toDbDate(range.start),
            lte: toDbDate(range.end),
          },
        },
        select: { score: true },
      }),
      this.prisma.companionState.findUnique({
        where: { userId },
        select: { buddyName: true },
      }),
      this.prisma.xpEvent.aggregate({
        where: { userId },
        _sum: { xp: true },
      }),
      this.prisma.coinLedger.aggregate({
        where: { userId },
        _sum: { xpEarned: true },
      }),
    ]);
    const buddyName = companion?.buddyName ?? 'Mango ji';
    const stage = stageForXp((xp._sum.xp ?? 0) + (questXp._sum.xpEarned ?? 0));
    return calculateFoodStory({
      period,
      periodLabel: periodLabel(period, range.start, range.end),
      foods: meals.flatMap((meal) =>
        meal.items.map((item) => ({
          name: item.nameSnapshot,
          proteinG: item.proteinG,
        })),
      ),
      longestStreakDays: streak?.longestCount ?? 0,
      completedKhelScores: scores.map((session) => session.score),
      buddyName,
      buddyStageName: stage.name.replace('Mango', buddyName),
    });
  }
}
