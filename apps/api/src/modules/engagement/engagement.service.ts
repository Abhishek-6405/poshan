import { Injectable } from '@nestjs/common';
import {
  companionMood,
  computeLoggingStreak,
  localDateOf,
  rewardMessage,
  stageForXp,
  toStreakSummary,
  xpKindsForDay,
  XP_RULES,
  type CompanionView,
  type Rewards,
  type StreakState,
  type XpKind,
} from '@poshan/shared';
import { fromDbDate, toDbDate } from '../../common/local-date';
import { getUserTimezone } from '../../common/user-timezone';
import { PrismaService } from '../../prisma/prisma.service';
import { WorldService } from '../world/world.service';

const LOGGING_STREAK = 'logging';

export type DayFacts = {
  mealsLogged: number;
  loggedMealTypes: string[];
  proteinEatenG: number;
  proteinTargetG: number | null;
  weighedIn: boolean;
};

@Injectable()
export class EngagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly world: WorldService,
  ) {}

  async today(userId: string): Promise<string> {
    return localDateOf(new Date(), await getUserTimezone(this.prisma, userId));
  }

  /** Recomputes the logging streak from history and stores the result. */
  async streak(userId: string, today: string): Promise<StreakState> {
    const rows = await this.prisma.mealLog.findMany({
      // Back-filled meals count for nutrition, never for the streak.
      where: {
        userId,
        deletedAt: null,
        isBackfilled: false,
        items: { some: {} },
      },
      select: { localDate: true },
      distinct: ['localDate'],
    });
    const dates = rows.map((r) => fromDbDate(r.localDate));
    const state = computeLoggingStreak(dates, today);
    const lastLogged = dates
      .filter((d) => d <= today)
      .sort()
      .pop();
    const data = {
      currentCount: state.current,
      longestCount: state.longest,
      freezesAvailable: state.freezesAvailable,
      lastLoggedDate: lastLogged ? toDbDate(lastLogged) : null,
    };
    await this.prisma.streak.upsert({
      where: { userId_kind: { userId, kind: LOGGING_STREAK } },
      update: data,
      create: { ...data, userId, kind: LOGGING_STREAK },
    });
    return state;
  }

  async dayFacts(userId: string, date: string): Promise<DayFacts> {
    const [meals, target, weighIns] = await Promise.all([
      this.prisma.mealLog.findMany({
        // Facts feed XP rules; back-filled meals must not earn for past days.
        where: {
          userId,
          localDate: toDbDate(date),
          deletedAt: null,
          isBackfilled: false,
          items: { some: {} },
        },
        select: { mealType: true, items: { select: { proteinG: true } } },
      }),
      this.prisma.macroTarget.findFirst({
        where: { userId, weekStartDate: { lte: toDbDate(date) } },
        orderBy: { weekStartDate: 'desc' },
        select: { proteinG: true },
      }),
      this.prisma.weightLog.count({
        where: { userId, localDate: toDbDate(date), deletedAt: null },
      }),
    ]);
    return {
      mealsLogged: meals.length,
      loggedMealTypes: [...new Set(meals.map((m) => m.mealType))],
      proteinEatenG: meals.reduce(
        (s, m) => s + m.items.reduce((a, i) => a + i.proteinG, 0),
        0,
      ),
      proteinTargetG: target?.proteinG ?? null,
      weighedIn: weighIns > 0,
    };
  }

  /** Mango's view: XP comes only from stored consistency events. */
  async companion(userId: string, facts: DayFacts): Promise<CompanionView> {
    const [sum, state, questXp] = await Promise.all([
      this.prisma.xpEvent.aggregate({ where: { userId }, _sum: { xp: true } }),
      this.prisma.companionState.findUnique({ where: { userId } }),
      this.prisma.coinLedger.aggregate({
        where: { userId },
        _sum: { xpEarned: true },
      }),
    ]);
    const xp = (sum._sum.xp ?? 0) + (questXp._sum.xpEarned ?? 0);
    const stage = stageForXp(xp);
    const mood = companionMood({
      loggedToday: facts.mealsLogged > 0,
      allMainMeals: ['BREAKFAST', 'LUNCH', 'DINNER'].every((t) =>
        facts.loggedMealTypes.includes(t),
      ),
      proteinHit: Boolean(
        facts.proteinTargetG && facts.proteinEatenG >= facts.proteinTargetG,
      ),
    });
    await this.prisma.companionState.upsert({
      where: { userId },
      update: { xp, stage: stage.stage, mood },
      create: { userId, xp, stage: stage.stage, mood },
    });
    return {
      name: state?.buddyName ?? 'Mango ji',
      buddyType: (state?.buddyType ?? 'MANGO') as CompanionView['buddyType'],
      buddyName: state?.buddyName ?? 'Mango ji',
      stage: stage.stage,
      stageName: stage.name.replace('Mango', state?.buddyName ?? 'Mango ji'),
      xp,
      stageMinXp: stage.minXp,
      nextStageXp: stage.nextStageXp,
      mood,
    };
  }

  /**
   * Call after logging a meal or weight for `date`. Awards any new XP for that day
   * (each kind at most once per day), updates the streak and reports a level-up.
   */
  async recordActivity(userId: string, date: string): Promise<Rewards> {
    const previousQuestXp =
      (
        await this.prisma.coinLedger.aggregate({
          where: { userId },
          _sum: { xpEarned: true },
        })
      )._sum.xpEarned ?? 0;
    await this.world.sync(userId);
    const today = await this.today(userId);
    const [facts, streak, before] = await Promise.all([
      this.dayFacts(userId, date),
      this.streak(userId, today),
      this.prisma.xpEvent.aggregate({ where: { userId }, _sum: { xp: true } }),
    ]);
    const comeback = date === today && streak.comebackToday;
    const earned = xpKindsForDay({ ...facts, comeback });

    const existing = await this.prisma.xpEvent.findMany({
      where: { userId, localDate: toDbDate(date) },
      select: { kind: true },
    });
    const have = new Set(existing.map((e) => e.kind));
    const fresh: XpKind[] = earned.filter((k) => !have.has(k));
    if (fresh.length) {
      await this.prisma.xpEvent.createMany({
        data: fresh.map((kind) => ({
          userId,
          kind,
          localDate: toDbDate(date),
          xp: XP_RULES[kind],
        })),
        skipDuplicates: true,
      });
    }

    const todayFacts =
      date === today ? facts : await this.dayFacts(userId, today);
    const companion = await this.companion(userId, todayFacts);
    const beforeStage = stageForXp(
      (before._sum.xp ?? 0) + previousQuestXp,
    ).stage;
    const xpGained = fresh.reduce((s, k) => s + XP_RULES[k], 0);
    return {
      xpGained,
      kinds: fresh,
      levelUp:
        companion.stage > beforeStage
          ? { stage: companion.stage, stageName: companion.stageName }
          : null,
      comeback: fresh.includes('COMEBACK'),
      message: rewardMessage(fresh),
      streak: toStreakSummary(streak),
      companion,
    };
  }
}
