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
} from '@poshan/shared';
import { fromDbDate, toDbDate } from '../../common/local-date';
import { getUserTimezone } from '../../common/user-timezone';
import { PrismaService } from '../../prisma/prisma.service';
import { WorldService, type WorldTx } from '../world/world.service';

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

  async today(userId: string, now = new Date()): Promise<string> {
    return localDateOf(now, await getUserTimezone(this.prisma, userId));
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

  async dayFacts(userId: string, date: string, tx: WorldTx = this.prisma): Promise<DayFacts> {
    const [meals, target, weighIns] = await Promise.all([
      tx.mealLog.findMany({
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
      tx.macroTarget.findFirst({
        where: { userId, weekStartDate: { lte: toDbDate(date) } },
        orderBy: { weekStartDate: 'desc' },
        select: { proteinG: true },
      }),
      tx.weightLog.count({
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
    return this.world.withUser(userId, (tx) => this.companionLocked(tx, userId, facts));
  }

  private async totalXp(tx: WorldTx, userId: string): Promise<number> {
    const [activity, quests] = await Promise.all([
      tx.xpEvent.aggregate({ where: { userId }, _sum: { xp: true } }),
      tx.coinLedger.aggregate({ where: { userId }, _sum: { xpEarned: true } }),
    ]);
    return (activity._sum.xp ?? 0) + (quests._sum.xpEarned ?? 0);
  }

  private async companionLocked(tx: WorldTx, userId: string, facts: DayFacts): Promise<CompanionView> {
    const [xp, state] = await Promise.all([
      this.totalXp(tx, userId),
      tx.companionState.findUnique({ where: { userId } }),
    ]);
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
    await tx.companionState.upsert({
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
   * Evaluate current-day meal or weight activity, at most once per XP kind.
   * Historical corrections do not trigger reward synchronization.
   */
  async recordActivity(
    userId: string,
    date: string,
    now = new Date(),
  ): Promise<Rewards | undefined> {
    const today = await this.today(userId, now);
    if (date !== today) return undefined;

    const streak = await this.streak(userId, today);
    return this.world.withUser(userId, async (tx) => {
      const beforeStage = stageForXp(await this.totalXp(tx, userId)).stage;
      await this.world.syncLocked(tx, userId, now);
      const facts = await this.dayFacts(userId, date, tx);
      const candidates = xpKindsForDay({ ...facts, comeback: streak.comebackToday });
      const inserted = candidates.length
        ? await tx.xpEvent.createManyAndReturn({
            data: candidates.map((kind) => ({
              userId,
              kind,
              localDate: toDbDate(date),
              xp: XP_RULES[kind],
            })),
            skipDuplicates: true,
            select: { kind: true, xp: true },
          })
        : [];
      const kinds = candidates.filter((kind) => inserted.some((event) => event.kind === kind));
      const companion = await this.companionLocked(tx, userId, facts);
      return {
        xpGained: inserted.reduce((sum, event) => sum + event.xp, 0),
        kinds,
        levelUp:
          companion.stage > beforeStage
            ? { stage: companion.stage, stageName: companion.stageName }
            : null,
        comeback: kinds.includes('COMEBACK'),
        message: rewardMessage(kinds),
        streak: toStreakSummary(streak),
        companion,
      };
    });
  }
}
