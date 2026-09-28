import { computeTrendSeries } from '@poshan/shared';

describe('Trend weight (EMA, alpha 0.1)', () => {
  it('starts at the first weigh-in and smooths later ones', () => {
    const series = computeTrendSeries([
      { date: '2026-09-01', weightKg: 80 },
      { date: '2026-09-02', weightKg: 81 },
      { date: '2026-09-03', weightKg: 79 },
    ]);
    expect(series.map((p) => p.trendKg)).toEqual([
      80,
      80.1,
      expect.closeTo(79.99, 5),
    ]);
  });

  it('holds the previous trend on days without a weigh-in and never invents weights', () => {
    const series = computeTrendSeries([
      { date: '2026-09-01', weightKg: 80 },
      { date: '2026-09-04', weightKg: 78 },
    ]);
    expect(series.map((p) => p.date)).toEqual([
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
    ]);
    expect(series.map((p) => p.weightKg)).toEqual([80, null, null, 78]);
    expect(series[1]?.trendKg).toBe(80);
    expect(series[2]?.trendKg).toBe(80);
    expect(series[3]?.trendKg).toBeCloseTo(79.8);
  });

  it('averages several weigh-ins on the same day', () => {
    const series = computeTrendSeries([
      { date: '2026-09-01', weightKg: 80 },
      { date: '2026-09-01', weightKg: 81 },
    ]);
    expect(series).toEqual([
      { date: '2026-09-01', weightKg: 80.5, trendKg: 80.5 },
    ]);
  });

  it('handles unsorted input and empty history', () => {
    expect(computeTrendSeries([])).toEqual([]);
    const series = computeTrendSeries([
      { date: '2026-09-02', weightKg: 70 },
      { date: '2026-09-01', weightKg: 71 },
    ]);
    expect(series[0]).toEqual({
      date: '2026-09-01',
      weightKg: 71,
      trendKg: 71,
    });
    expect(series[1]?.trendKg).toBeCloseTo(70.9);
  });

  it('never produces NaN across a long gap', () => {
    const series = computeTrendSeries([
      { date: '2026-01-01', weightKg: 90 },
      { date: '2026-03-01', weightKg: 85 },
    ]);
    expect(series.every((p) => Number.isFinite(p.trendKg))).toBe(true);
    expect(series.filter((p) => p.weightKg !== null)).toHaveLength(2);
  });
});
