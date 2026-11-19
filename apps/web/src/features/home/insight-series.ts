/**
 * Pure helpers for the Home insight sparklines. Self-contained so the
 * node --test file can run them without a bundler.
 */

/** The values of the last n trend points, order kept, nulls skipped. */
export function lastNPoints(
  trend: readonly { trendKg: number | null }[],
  n: number,
): number[] {
  return trend
    .map((point) => point.trendKg)
    .filter(
      (value): value is number =>
        typeof value === "number" && Number.isFinite(value),
    )
    .slice(-n);
}

export type SparklinePoint = { x: number; y: number };

/** Coordinates for the values spread across the box; empty for no values. */
export function sparklinePoints(
  values: readonly number[],
  width: number,
  height: number,
  padding: number,
): SparklinePoint[] {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return [];
  const innerW = width - padding * 2;
  const innerH = height - padding * 2;
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const range = max - min;
  return finite.map((value, index) => ({
    x:
      padding +
      (finite.length === 1 ? innerW / 2 : (index / (finite.length - 1)) * innerW),
    // Equal values draw a centred flat line instead of dividing by zero.
    y:
      range === 0
        ? padding + innerH / 2
        : padding + innerH - ((value - min) / range) * innerH,
  }));
}

/**
 * SVG path for the values. Empty string for no points; a single point gives
 * a bare move ("M x y") the caller can render as a dot. Space-separated,
 * comma-free, two-decimal coordinates, never NaN.
 */
export function sparklinePath(
  values: readonly number[],
  width: number,
  height: number,
  padding: number,
): string {
  const points = sparklinePoints(values, width, height, padding);
  if (points.length === 0) return "";
  const coordinate = (value: number) =>
    String(Math.round(value * 100) / 100);
  return points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${coordinate(point.x)} ${coordinate(point.y)}`,
    )
    .join(" ");
}

/** Last n weekly blendedTdee values, oldest to newest, nulls ignored. */
export function weeklySeries(
  history: readonly { weekStartDate: string; blendedTdee: number | null }[],
  n: number,
): number[] {
  return [...history]
    .sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate))
    .map((row) => row.blendedTdee)
    .filter(
      (value): value is number =>
        typeof value === "number" && Number.isFinite(value),
    )
    .slice(-n);
}

/** Signed difference between the last two values; null with fewer than 2. */
export function weeklyChange(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  return Math.round(values[values.length - 1] - values[values.length - 2]);
}
