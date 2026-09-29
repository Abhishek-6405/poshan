/**
 * Weight logging and the smoothed trend weight (exponential moving average).
 */

import { z } from "zod";
import { TREND_WEIGHT_ALPHA } from "./constants";
import { LocalDateSchema, addDays } from "./dates";
import { RewardsSchema } from "./engagement";
import { WeightKgSchema } from "./profile";

export const CreateWeightRequestSchema = z.object({
  weightKg: WeightKgSchema,
  loggedAt: z.string().datetime({ offset: true }).optional(),
  note: z.string().trim().max(200).optional(),
});
export type CreateWeightRequest = z.infer<typeof CreateWeightRequestSchema>;

export const WeightRangeQuerySchema = z
  .object({
    from: LocalDateSchema.optional(),
    to: LocalDateSchema.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, "`from` must be on or before `to`");
export type WeightRangeQuery = z.infer<typeof WeightRangeQuerySchema>;

export const WeightLogSchema = z.object({
  id: z.string().uuid(),
  weightKg: z.number(),
  loggedAt: z.string(),
  localDate: z.string(),
  note: z.string().nullable(),
});
export type WeightLog = z.infer<typeof WeightLogSchema>;

/** One point per calendar day. weightKg is null on days without a weigh-in. */
export const TrendPointSchema = z.object({
  date: z.string(),
  weightKg: z.number().nullable(),
  trendKg: z.number(),
});
export type TrendPoint = z.infer<typeof TrendPointSchema>;

export const WeightListResponseSchema = z.object({
  logs: z.array(WeightLogSchema),
  trend: z.array(TrendPointSchema),
  latestTrendKg: z.number().nullable(),
});
export type WeightListResponse = z.infer<typeof WeightListResponseSchema>;

export const CreateWeightResponseSchema = z.object({
  weightLog: WeightLogSchema,
  trendWeightKg: z.number(),
  rewards: RewardsSchema.optional(),
});
export type CreateWeightResponse = z.infer<typeof CreateWeightResponseSchema>;

export type WeighIn = { date: string; weightKg: number };

/**
 * Daily EMA trend: trend = alpha x weight + (1 - alpha) x previous trend.
 * Several weigh-ins on one day are averaged. Days without a weigh-in hold the
 * previous trend and keep weightKg null, so no values are invented.
 */
export function computeTrendSeries(
  weighIns: WeighIn[],
  alpha: number = TREND_WEIGHT_ALPHA,
): TrendPoint[] {
  const byDay = new Map<string, number[]>();
  for (const w of weighIns) {
    if (!Number.isFinite(w.weightKg)) continue;
    byDay.set(w.date, [...(byDay.get(w.date) ?? []), w.weightKg]);
  }
  const days = [...byDay.keys()].sort();
  const first = days[0];
  const last = days[days.length - 1];
  if (!first || !last) return [];

  const points: TrendPoint[] = [];
  let trend: number | null = null;
  for (let date = first; date <= last; date = addDays(date, 1)) {
    const values = byDay.get(date);
    const weightKg = values ? values.reduce((a, b) => a + b, 0) / values.length : null;
    if (weightKg !== null) {
      trend = trend === null ? weightKg : alpha * weightKg + (1 - alpha) * trend;
    }
    if (trend !== null) {
      points.push({ date, weightKg, trendKg: trend });
    }
  }
  return points;
}

/** One decimal place for showing weights. */
export function roundKg(value: number): number {
  return Math.round(value * 10) / 10;
}
