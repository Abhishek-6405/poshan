import { Injectable, NotFoundException } from '@nestjs/common';
import type { WeightLog as WeightLogRow } from '@prisma/client';
import {
  computeTrendSeries,
  localDateOf,
  roundKg,
  type CreateWeightRequest,
  type CreateWeightResponse,
  type WeightListResponse,
  type WeightLog,
  type WeightRangeQuery,
} from '@poshan/shared';
import { fromDbDate, toDbDate } from '../../common/local-date';
import { getUserTimezone } from '../../common/user-timezone';
import { PrismaService } from '../../prisma/prisma.service';
import { EngagementService } from '../engagement/engagement.service';

function toWeightDto(row: WeightLogRow): WeightLog {
  return {
    id: row.id,
    weightKg: row.weightKg,
    loggedAt: row.loggedAt.toISOString(),
    localDate: fromDbDate(row.localDate),
    note: row.note,
  };
}

@Injectable()
export class WeightService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engagement: EngagementService,
  ) {}

  async create(
    userId: string,
    input: CreateWeightRequest,
  ): Promise<CreateWeightResponse> {
    const timezone = await getUserTimezone(this.prisma, userId);
    const now = new Date();
    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : now;
    const localDate = localDateOf(loggedAt, timezone);
    const row = await this.prisma.weightLog.create({
      data: {
        userId,
        weightKg: input.weightKg,
        loggedAt,
        localDate: toDbDate(localDate),
        note: input.note ?? null,
      },
    });
    const trend = computeTrendSeries(await this.allWeighIns(userId));
    const latest = trend[trend.length - 1];
    return {
      weightLog: toWeightDto(row),
      trendWeightKg: roundKg(latest?.trendKg ?? row.weightKg),
      rewards:
        localDate === localDateOf(now, timezone)
          ? await this.engagement.recordActivity(userId, localDate, now)
          : undefined,
    };
  }

  /** Logs in range plus the trend; the trend uses all history so it starts smoothly. */
  async list(
    userId: string,
    query: WeightRangeQuery,
  ): Promise<WeightListResponse> {
    const rows = await this.prisma.weightLog.findMany({
      where: { userId, deletedAt: null },
      orderBy: { loggedAt: 'asc' },
    });
    const inRange = (date: string) =>
      (!query.from || date >= query.from) && (!query.to || date <= query.to);

    const trend = computeTrendSeries(
      rows.map((r) => ({
        date: fromDbDate(r.localDate),
        weightKg: r.weightKg,
      })),
    );
    const latest = trend[trend.length - 1];
    return {
      logs: rows
        .filter((r) => inRange(fromDbDate(r.localDate)))
        .map(toWeightDto),
      trend: trend
        .filter((p) => inRange(p.date))
        .map((p) => ({
          date: p.date,
          weightKg: p.weightKg === null ? null : roundKg(p.weightKg),
          trendKg: roundKg(p.trendKg),
        })),
      latestTrendKg: latest ? roundKg(latest.trendKg) : null,
    };
  }

  async remove(userId: string, id: string): Promise<{ ok: true }> {
    const result = await this.prisma.weightLog.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (result.count === 0)
      throw new NotFoundException('Weight entry not found');
    return { ok: true };
  }

  private async allWeighIns(userId: string) {
    const rows = await this.prisma.weightLog.findMany({
      where: { userId, deletedAt: null },
      select: { localDate: true, weightKg: true },
    });
    return rows.map((r) => ({
      date: fromDbDate(r.localDate),
      weightKg: r.weightKg,
    }));
  }
}
