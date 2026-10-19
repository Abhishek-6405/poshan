import { BadRequestException, Injectable } from '@nestjs/common';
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

  async history(userId: string) {
    const timezone = await getUserTimezone(this.prisma, userId);
    const today = localDateOf(new Date(), timezone);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { createdAt: true },
    });
    const earliest = localDateOf(user.createdAt, timezone);
    const entries: { period: FoodStoryPeriod; start: string; label: string }[] =
      [];
    for (const period of ['week', 'month'] as const) {
      let range = previousRange(period, today);
      for (let index = 0; index < 104 && range.end >= earliest; index += 1) {
        entries.push({
          period,
          start: range.start,
          label: `${period === 'week' ? 'Week' : 'Month'} · ${periodLabel(period, range.start, range.end)}`,
        });
        range = previousRange(period, range.start);
      }
    }
    return entries;
  }

  async get(userId: string, rawPeriod: string, requestedStart?: string) {
    const period = FoodStoryPeriodSchema.parse(rawPeriod);
    const timezone = await getUserTimezone(this.prisma, userId);
    const today = localDateOf(new Date(), timezone);
    let range = previousRange(period, today);
    if (requestedStart) {
      const startDate = new Date(`${requestedStart}T12:00:00Z`);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(requestedStart) ||
        !Number.isFinite(startDate.getTime()) ||
        startDate.toISOString().slice(0, 10) !== requestedStart ||
        (period === 'week'
          ? startDate.getUTCDay() !== 1
          : startDate.getUTCDate() !== 1)
      )
        throw new BadRequestException('Choose a valid story period.');
      if (period === 'week')
        range = { start: requestedStart, end: addDays(requestedStart, 6) };
      else {
        startDate.setUTCMonth(startDate.getUTCMonth() + 1);
        range = {
          start: requestedStart,
          end: addDays(startDate.toISOString().slice(0, 10), -1),
        };
      }
      if (range.end >= today)
        throw new BadRequestException('This story period is not complete yet.');
    }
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
          items: {
            select: {
              nameSnapshot: true,
              proteinG: true,
              food: { select: { nameHi: true, nameMr: true } },
            },
          },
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
    const story = calculateFoodStory({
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
    const names = new Map(
      meals.flatMap((meal) =>
        meal.items.map((item) => [item.nameSnapshot, item.food] as const),
      ),
    );
    const topProtein = story.topProteinFood
      ? names.get(story.topProteinFood)
      : null;
    const favourite = story.favouriteMeal
      ? names.get(story.favouriteMeal)
      : null;
    return {
      ...story,
      topProteinFoodHi: topProtein?.nameHi ?? null,
      topProteinFoodMr: topProtein?.nameMr ?? null,
      favouriteMealHi: favourite?.nameHi ?? null,
      favouriteMealMr: favourite?.nameMr ?? null,
    };
  }
}
