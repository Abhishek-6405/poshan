import { Injectable } from '@nestjs/common';
import {
  CARE_MESSAGE,
  addDays,
  computeTrendSeries,
  roundKg,
  toStreakSummary,
  weekStartOf,
  type DashboardToday,
  type MealType,
  type WeeklySummary,
} from '@poshan/shared';
import { fromDbDate } from '../../common/local-date';
import { PrismaService } from '../../prisma/prisma.service';
import { EngagementService } from '../engagement/engagement.service';
import { MealsService } from '../meals/meals.service';
import { MetabolismService } from '../metabolism/metabolism.service';
import { WorldService } from '../world/world.service';

const TREND_DAYS = 30;

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly meals: MealsService,
    private readonly engagement: EngagementService,
    private readonly metabolism: MetabolismService,
    private readonly world: WorldService,
  ) {}

  async today(userId: string): Promise<DashboardToday> {
    // First open after the Monday boundary runs the weekly update.
    await this.metabolism.ensureCurrentWeek(userId);
    await this.world.sync(userId);
    const today = await this.engagement.today(userId);

    const [day, streak, facts, weekly, care, weights] = await Promise.all([
      this.meals.getDay(userId, today),
      this.engagement.streak(userId, today),
      this.engagement.dayFacts(userId, today),
      this.metabolism.current(userId),
      this.metabolism.needsCare(userId, today),
      this.prisma.weightLog.findMany({
        where: { userId, deletedAt: null },
        select: { localDate: true, weightKg: true },
      }),
    ]);
    const companion = await this.engagement.companion(userId, facts);

    const series = computeTrendSeries(
      weights.map((w) => ({
        date: fromDbDate(w.localDate),
        weightKg: w.weightKg,
      })),
    );
    const from = addDays(today, -(TREND_DAYS - 1));
    const latest = series[series.length - 1];
    const weekStart = weekStartOf(today);

    return {
      day,
      streak: toStreakSummary(streak),
      companion,
      weekly,
      care: care ? { message: CARE_MESSAGE } : null,
      trend: series
        .filter((p) => p.date >= from)
        .map((p) => ({
          date: p.date,
          weightKg: p.weightKg === null ? null : roundKg(p.weightKg),
          trendKg: roundKg(p.trendKg),
        })),
      latestTrendKg: latest ? roundKg(latest.trendKg) : null,
      habits: {
        mealTypesLogged: facts.loggedMealTypes as MealType[],
        proteinHit: Boolean(
          facts.proteinTargetG && facts.proteinEatenG >= facts.proteinTargetG,
        ),
        weighedInThisWeek: series.some(
          (p) => p.weightKg !== null && p.date >= weekStart,
        ),
      },
    };
  }

  async weeklySummary(
    userId: string,
  ): Promise<{ weekly: WeeklySummary | null }> {
    await this.metabolism.ensureCurrentWeek(userId);
    return { weekly: await this.metabolism.current(userId) };
  }
}
