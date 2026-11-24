import { Injectable, Logger } from '@nestjs/common';
import type { TdeeEstimate as TdeeEstimateRow } from '@prisma/client';
import {
  METABOLISM,
  activeFestival,
  FestivalModeSchema,
  fastingSafeCalories,
  addDays,
  ageFromDateOfBirth,
  blendTdee,
  computeDataTdee,
  computeTrendSeries,
  computeWeeklyTargets,
  estimateStartingTdee,
  explainWeeklyTargets,
  localDateOf,
  mifflinStJeorBmr,
  needsCare,
  weekStartOf,
  type DailyIntake,
  type MetabolismHistoryResponse,
  type TdeeEstimate,
  type WeeklySummary,
} from '@poshan/shared';
import { fromDbDate, toDbDate } from '../../common/local-date';
import { getUserTimezone } from '../../common/user-timezone';
import { PrismaService } from '../../prisma/prisma.service';
import { toMacroTargetDto } from '../users/users.mappers';

function toEstimateDto(row: TdeeEstimateRow): TdeeEstimate {
  return {
    weekStartDate: fromDbDate(row.weekStartDate),
    formulaTdee: Math.round(row.formulaTdee),
    dataTdee: row.dataTdee === null ? null : Math.round(row.dataTdee),
    blendedTdee: Math.round(row.blendedTdee),
    confidence: Math.round(row.confidence * 100) / 100,
    avgDailyIntakeKcal:
      row.avgDailyIntakeKcal === null
        ? null
        : Math.round(row.avgDailyIntakeKcal),
    trendWeightDeltaKg:
      row.trendWeightDeltaKg === null
        ? null
        : Math.round(row.trendWeightDeltaKg * 100) / 100,
    daysUsed: row.daysUsed,
    explanation: row.explanation,
  };
}

@Injectable()
export class MetabolismService {
  private readonly logger = new Logger(MetabolismService.name);

  constructor(private readonly prisma: PrismaService) {}

  private async localToday(userId: string): Promise<string> {
    return localDateOf(new Date(), await getUserTimezone(this.prisma, userId));
  }

  /** Runs the weekly update once, on the first app open after the Monday boundary. */
  async ensureCurrentWeek(userId: string): Promise<void> {
    const weekStart = weekStartOf(await this.localToday(userId));
    const exists = await this.prisma.tdeeEstimate.findUnique({
      where: {
        userId_weekStartDate: { userId, weekStartDate: toDbDate(weekStart) },
      },
      select: { id: true },
    });
    if (exists) return;
    try {
      await this.recalculate(userId);
    } catch (err) {
      this.logger.warn(
        `Weekly update failed for ${userId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** Refresh an existing weekly pair after the initial goal target commits. */
  async refreshAfterGoalChange(userId: string, today: string): Promise<void> {
    try {
      const estimate = await this.prisma.tdeeEstimate.findUnique({
        where: {
          userId_weekStartDate: {
            userId,
            weekStartDate: toDbDate(weekStartOf(today)),
          },
        },
        select: { id: true },
      });
      if (estimate && !(await this.recalculate(userId, today))) {
        this.logger.warn(
          `Weekly update skipped after goal change for ${userId}: missing prerequisites`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Weekly update failed after goal change for ${userId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** Recalculates the estimate and targets for the given local day, defaulting to today. */
  async recalculate(
    userId: string,
    localDate?: string,
  ): Promise<WeeklySummary | null> {
    const today = localDate ?? (await this.localToday(userId));
    const weekStart = weekStartOf(today);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        goals: {
          where: { isActive: true },
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
        weightLogs: {
          where: { deletedAt: null },
          select: { localDate: true, weightKg: true },
        },
      },
    });
    const profile = user?.profile;
    const goal = user?.goals[0];
    if (
      !user ||
      !profile?.dateOfBirth ||
      !profile.sex ||
      !profile.heightCm ||
      !profile.activityLevel ||
      !goal ||
      user.weightLogs.length === 0
    ) {
      return null;
    }

    const trend = computeTrendSeries(
      user.weightLogs.map((w) => ({
        date: fromDbDate(w.localDate),
        weightKg: w.weightKg,
      })),
    );
    const weightKg = trend[trend.length - 1].trendKg;
    const ageYears = ageFromDateOfBirth(
      profile.dateOfBirth,
      toDbDate(weekStart),
    );
    const formulaTdee = estimateStartingTdee(
      mifflinStJeorBmr({
        weightKg,
        heightCm: profile.heightCm,
        ageYears,
        sex: profile.sex,
      }),
      profile.activityLevel,
    );

    const windowEnd = addDays(weekStart, -1);
    const windowStart = addDays(weekStart, -METABOLISM.WINDOW_DAYS);
    const intake = await this.dailyIntake(userId, windowStart, windowEnd);
    const data = computeDataTdee({ intake, trend, windowStart, windowEnd });
    const { blendedTdee, confidence } = blendTdee(formulaTdee, data);
    const care = needsCare(intake, profile.sex, windowEnd);

    const previous = await this.prisma.macroTarget.findFirst({
      where: { userId, weekStartDate: { lt: toDbDate(weekStart) } },
      orderBy: { weekStartDate: 'desc' },
    });
    const previousCaloriesKcal = previous?.caloriesKcal ?? null;
    const result = computeWeeklyTargets({
      blendedTdee,
      goal: goal.type,
      weightKg,
      sex: profile.sex,
      ageYears,
      doctorSupervised: user.doctorSupervised,
      weeklyRatePct: goal.weeklyRatePct,
      previousCaloriesKcal,
      care,
    });
    const festival = FestivalModeSchema.safeParse(profile.festivalMode);
    const fasting = activeFestival(
      {
        festivalMode: festival.success ? festival.data : null,
        festivalStart: profile.festivalStart
          ? fromDbDate(profile.festivalStart)
          : null,
        festivalEnd: profile.festivalEnd
          ? fromDbDate(profile.festivalEnd)
          : null,
      },
      today,
    );
    if (fasting) {
      const calories = fastingSafeCalories(
        result.caloriesKcal,
        previousCaloriesKcal,
        profile.sex,
      );
      result.carbsG += Math.max(0, calories - result.caloriesKcal) / 4;
      result.caloriesKcal = calories;
    }
    const explanation = explainWeeklyTargets({
      formulaTdee,
      blendedTdee,
      confidence,
      data,
      result,
      previousCaloriesKcal,
    });

    const key = {
      userId_weekStartDate: { userId, weekStartDate: toDbDate(weekStart) },
    };
    const estimateData = {
      formulaTdee,
      dataTdee: data.dataTdee,
      blendedTdee,
      confidence,
      avgDailyIntakeKcal: data.avgIntakeKcal,
      trendWeightDeltaKg: data.trendDeltaKg,
      daysUsed: data.reason === 'OK' ? data.foodDays : 0,
      explanation,
    };
    const targetData = {
      caloriesKcal: result.caloriesKcal,
      proteinG: result.proteinG,
      carbsG: result.carbsG,
      fatG: result.fatG,
      explanation,
    };
    const [estimate, target] = await this.prisma.$transaction([
      this.prisma.tdeeEstimate.upsert({
        where: key,
        update: estimateData,
        create: { ...estimateData, userId, weekStartDate: toDbDate(weekStart) },
      }),
      this.prisma.macroTarget.upsert({
        where: key,
        update: targetData,
        create: { ...targetData, userId, weekStartDate: toDbDate(weekStart) },
      }),
    ]);
    return {
      estimate: toEstimateDto(estimate),
      target: toMacroTargetDto(target),
    };
  }

  async current(userId: string): Promise<WeeklySummary | null> {
    const weekStart = toDbDate(weekStartOf(await this.localToday(userId)));
    const key = { userId_weekStartDate: { userId, weekStartDate: weekStart } };
    const [estimate, target] = await Promise.all([
      this.prisma.tdeeEstimate.findUnique({ where: key }),
      this.prisma.macroTarget.findUnique({ where: key }),
    ]);
    return estimate && target
      ? { estimate: toEstimateDto(estimate), target: toMacroTargetDto(target) }
      : null;
  }

  async history(userId: string): Promise<MetabolismHistoryResponse> {
    const [estimates, targets] = await Promise.all([
      this.prisma.tdeeEstimate.findMany({
        where: { userId },
        orderBy: { weekStartDate: 'desc' },
        take: 52,
      }),
      this.prisma.macroTarget.findMany({
        where: { userId },
        orderBy: { weekStartDate: 'desc' },
        take: 52,
      }),
    ]);
    return {
      estimates: estimates.map(toEstimateDto),
      targets: targets.map(toMacroTargetDto),
    };
  }

  /** Care check over the recent days before today. */
  async needsCare(userId: string, today: string): Promise<boolean> {
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { sex: true },
    });
    if (!profile?.sex) return false;
    const end = addDays(today, -1);
    const intake = await this.dailyIntake(
      userId,
      addDays(end, -(METABOLISM.CARE_LOOKBACK_DAYS - 1)),
      end,
    );
    return needsCare(intake, profile.sex, end);
  }

  /** kcal per local day that has food logged; days without logs are absent (never 0). */
  async dailyIntake(
    userId: string,
    from: string,
    to: string,
  ): Promise<DailyIntake[]> {
    const [meals, statuses] = await Promise.all([
      this.prisma.mealLog.findMany({
        where: {
          userId,
          deletedAt: null,
          localDate: { gte: toDbDate(from), lte: toDbDate(to) },
        },
        select: { localDate: true, items: { select: { energyKcal: true } } },
      }),
      this.prisma.dayStatus.findMany({
        where: {
          userId,
          isIncomplete: true,
          localDate: { gte: toDbDate(from), lte: toDbDate(to) },
        },
        select: { localDate: true },
      }),
    ]);
    const incomplete = new Set(statuses.map((s) => fromDbDate(s.localDate)));
    const byDay = new Map<string, number>();
    for (const meal of meals) {
      const date = fromDbDate(meal.localDate);
      byDay.set(
        date,
        (byDay.get(date) ?? 0) +
          meal.items.reduce((s, i) => s + i.energyKcal, 0),
      );
    }
    return [...byDay.entries()].map(([date, kcal]) => ({
      date,
      kcal,
      incomplete: incomplete.has(date),
    }));
  }
}
