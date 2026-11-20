import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale, locale } from "../../i18n/index.ts";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  WeightKgSchema,
  addDays,
  type DashboardToday,
  type WeightListResponse,
} from "@poshan/shared";
import { api } from "../../lib/api.ts";
import { formatDayLabel, todayIn, useTimezone } from "../../lib/day.ts";
import { useToastStore } from "../../lib/toast.ts";
import { announceRewards } from "../../lib/rewards.ts";
import { Button, Chip } from "../../components/ui.tsx";

/** Fetch the widest range once; the tabs slice it on the client. */
const FETCH_DAYS = 1830;
const RANGES = [
  { key: "1W", days: 7 },
  { key: "1M", days: 30 },
  { key: "3M", days: 91 },
  { key: "6M", days: 182 },
  { key: "All", days: null },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function shortDate(date: string): string {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString(locale(), {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** Padded domain with evenly spaced, never-repeating tick labels. */
function weightAxis(values: number[]): {
  domain: [number, number];
  ticks: number[];
  decimals: number;
} {
  const lo = Math.min(...values) - 0.4;
  const hi = Math.max(...values) + 0.4;
  const step =
    [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20].find(
      (size) => (hi - lo) / size <= 5,
    ) ?? 50;
  const ticks: number[] = [];
  for (
    let value = Math.ceil(lo / step) * step;
    value <= hi + 1e-9;
    value += step
  )
    ticks.push(Number(value.toFixed(2)));
  return { domain: [lo, hi], ticks, decimals: step < 1 ? 1 : 0 };
}

export function ProgressPage() {
  useLocale();
  const timezone = useTimezone();
  const showToast = useToastStore((s) => s.show);
  const today = todayIn(timezone);
  const [data, setData] = useState<WeightListResponse | null>(null);
  const [dash, setDash] = useState<DashboardToday | null>(null);
  const [range, setRange] = useState<RangeKey>("1M");
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [weightText, setWeightText] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api
      .listWeight(addDays(today, -(FETCH_DAYS - 1)), today)
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err: unknown) =>
        setError(errorText(err, t("Could not load your weight history"))),
      );
  }, [today]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let active = true;
    api
      .getDashboard()
      .then((value) => {
        if (active) setDash(value);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = WeightKgSchema.safeParse(Number(weightText));
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t("Enter your weight in kg"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await api.logWeight({ weightKg: parsed.data });
      setWeightText("");
      setSheetOpen(false);
      announceRewards(
        res.rewards,
        t("Saved. Your trend is {{value1}} kg.", { value1: res.trendWeightKg }),
      );
      load();
    } catch (err) {
      setError(errorText(err, t("Could not save your weight")));
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    try {
      await api.deleteWeight(id);
      showToast({ message: t("Weigh-in removed.") });
      load();
    } catch (err) {
      setError(errorText(err, t("Could not remove that weigh-in")));
    }
  }

  const trend = data?.trend ?? [];
  const rangeDays = RANGES.find((entry) => entry.key === range)?.days ?? null;
  const points = rangeDays
    ? trend.filter((point) => point.date >= addDays(today, -(rangeDays - 1)))
    : trend;
  const sparse = points.length < 2;
  const axisValues = points.flatMap((point) =>
    point.weightKg === null
      ? [point.trendKg]
      : [point.trendKg, point.weightKg],
  );
  const axis = weightAxis(axisValues.length ? axisValues : [60, 70]);
  const signed = (value: number) =>
    `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;
  const lastPoint = trend.at(-1);
  const changeOver = (days: number): number | null => {
    if (!lastPoint) return null;
    const past = trend
      .filter((point) => point.date <= addDays(lastPoint.date, -days))
      .at(-1);
    return past ? lastPoint.trendKg - past.trendKg : null;
  };
  const ratePoints = trend.slice(-20);
  const rateFirst = ratePoints[0];
  const rateDays =
    rateFirst && lastPoint
      ? Math.round(
          (Date.parse(lastPoint.date) - Date.parse(rateFirst.date)) / 86400000,
        )
      : 0;
  const changeRate =
    rateFirst && lastPoint && rateDays >= 2
      ? ((lastPoint.trendKg - rateFirst.trendKg) / rateDays) * 7
      : null;
  const scaleWeights = points
    .map((point) => point.weightKg)
    .filter((value): value is number => value !== null);
  const rangeAverage = scaleWeights.length
    ? (
        scaleWeights.reduce((sum, value) => sum + value, 0) /
        scaleWeights.length
      ).toFixed(1)
    : "—";
  const recentLogs = [...(data?.logs ?? [])].reverse().slice(0, 10);

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col gap-4 px-4 py-8 pb-24">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight text-label-stone-900">
          {t("Weight trend")}
        </h1>
        <Link
          to="/"
          className="min-h-11 rounded-2xl px-3 py-2 text-sm font-semibold text-label-amber-800 hover:bg-tint-amber-50"
        >
          {t("← Home")}
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: t("3 Days"), value: changeOver(3) },
          { label: t("7 Days"), value: changeOver(7) },
          { label: t("14 Days"), value: changeOver(14) },
        ].map((tile) => (
          <div
            key={tile.label}
            className="rounded-3xl bg-surface/85 p-3 text-center shadow-sm ring-1 ring-line-amber-100"
          >
            <p className="text-xs font-semibold text-label-stone-500">{tile.label}</p>
            <p className="font-heading text-lg font-extrabold text-label-stone-900">
              {tile.value === null ? "—" : `${signed(tile.value)} kg`}
            </p>
            <p className="text-xs text-label-stone-500">{t("Change")}</p>
          </div>
        ))}
      </div>

      <section className="rounded-3xl bg-surface/85 p-4 shadow-sm ring-1 ring-line-amber-100">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <p className="text-sm font-semibold text-label-stone-900">
            {points.length
              ? `${shortDate(points[0].date)} – ${shortDate(points[points.length - 1].date)}`
              : "—"}
          </p>
          <p className="text-sm font-semibold text-label-stone-500">
            {t("Average: {{value1}} kg", { value1: rangeAverage })}
          </p>
        </div>
        <div
          role="group"
          aria-label={t("Range")}
          className="mt-3 flex flex-wrap gap-1.5"
        >
          {RANGES.map((entry) => (
            <Chip
              key={entry.key}
              selected={range === entry.key}
              onClick={() => setRange(entry.key)}
              className="!min-h-9 !px-3 text-sm"
            >
              {t(entry.key)}
            </Chip>
          ))}
        </div>
        <div
          className="relative mt-3 h-56"
          aria-label={t("Weight trend chart")}
          role="img"
        >
          {!data ? (
            <p className="text-label-stone-600">{t("Loading…")}</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={points}
                  margin={{ top: 8, right: 0, bottom: 0, left: 8 }}
                >
                  <CartesianGrid stroke="var(--color-chart-grid)" vertical={false} />
                  <XAxis
                    axisLine={{ stroke: "var(--color-chart-axis)" }}
                    tickLine={{ stroke: "var(--color-chart-axis)" }}
                    dataKey="date"
                    tickFormatter={shortDate}
                    tick={{ fontSize: 12, fill: "var(--color-chart-label)" }}
                    minTickGap={24}
                  />
                  <YAxis
                    axisLine={{ stroke: "var(--color-chart-axis)" }}
                    tickLine={{ stroke: "var(--color-chart-axis)" }}
                    orientation="right"
                    domain={axis.domain}
                    ticks={axis.ticks}
                    tick={{ fontSize: 12, fill: "var(--color-chart-label)" }}
                    tickFormatter={(v: number) => v.toFixed(axis.decimals)}
                    width={44}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: "var(--color-surface)", borderColor: "var(--color-tooltip-border)" }}
                    cursor={{ stroke: "var(--color-chart-cursor)" }}
                    labelFormatter={(label) => shortDate(String(label))}
                    formatter={(value, key) => [
                      `${Number(value).toFixed(1)} kg`,
                      key === "trendKg" ? t("Trend") : t("Weigh-in"),
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="weightKg"
                    stroke="var(--color-chart-weight)"
                    strokeWidth={1.5}
                    connectNulls
                    dot={{ r: 2.5, fill: "var(--color-chart-dot)", strokeWidth: 0 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="trendKg"
                    stroke="var(--color-chart-trend)"
                    strokeWidth={3}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
              {sparse && (
                <p className="absolute inset-x-4 top-2 text-center text-sm font-semibold text-label-stone-600">
                  {t("Your trend appears after a few weigh-ins.")}
                </p>
              )}
            </>
          )}
        </div>
        <div className="mt-2 flex justify-center gap-5 text-xs font-semibold text-label-stone-500">
          <span className="flex items-center gap-1.5">
            <span
              className="h-0.5 w-5 rounded-full bg-chart-dot"
              aria-hidden="true"
            />
            {t("Scale weight")}
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="h-1 w-5 rounded-full bg-chart-trend"
              aria-hidden="true"
            />
            {t("Trend weight")}
          </span>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-surface/85 p-4 shadow-sm ring-1 ring-line-amber-100">
          <p className="text-sm font-semibold text-label-stone-500">
            {t("Current trend")}
          </p>
          <p className="font-heading text-3xl font-extrabold text-label-stone-900">
            {data?.latestTrendKg ?? "—"}
            <span className="text-sm font-bold text-label-stone-500">
              {t(" kg")}
            </span>
          </p>
          <p className="text-xs text-label-stone-500">{t("Trend weight estimate")}</p>
        </div>
        <div className="rounded-3xl bg-surface/85 p-4 shadow-sm ring-1 ring-line-amber-100">
          <p className="text-sm font-semibold text-label-stone-500">
            {t("Change rate")}
          </p>
          <p className="font-heading text-3xl font-extrabold text-label-stone-900">
            {changeRate === null ? "—" : signed(changeRate)}
            <span className="text-sm font-bold text-label-stone-500">
              {t(" kg")}
            </span>
          </p>
          <p className="text-xs text-label-stone-500">{t("Weekly change")}</p>
          {changeRate !== null && (
            <p className="text-xs text-label-stone-500">
              {t("Change over {{value1}} days", { value1: rateDays })}
            </p>
          )}
        </div>
      </div>

      <Button onClick={() => setSheetOpen(true)} className="w-full">
        <span className="flex items-center justify-center gap-2">
          <Plus size={20} aria-hidden="true" />
          {t("Log weight")}
        </span>
      </Button>

      {error ? (
        <p className="text-sm text-label-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}

      {recentLogs.length > 0 ? (
        <section className="rounded-3xl bg-surface/85 p-5 shadow-sm ring-1 ring-line-amber-100">
          <h2 className="text-lg font-semibold text-label-stone-900">
            {t("Recent weigh-ins")}
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {recentLogs.map((log) => (
              <li
                key={log.id}
                className="flex items-center justify-between rounded-2xl bg-tint-stone-50 px-3 py-2 ring-1 ring-line-stone-200"
              >
                <span className="text-label-stone-800">
                  {formatDayLabel(log.localDate, today)}
                  {` · ${log.weightKg} kg`}
                </span>
                <button
                  type="button"
                  onClick={() => void remove(log.id)}
                  className="min-h-9 rounded-xl px-3 text-sm font-semibold text-label-stone-600 hover:bg-tint-stone-100"
                >
                  {t("Remove")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-3xl bg-surface/85 p-4 shadow-sm ring-1 ring-line-amber-100">
        <h2 className="text-sm font-semibold text-label-stone-500">{t("Energy")}</h2>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs text-label-stone-500">{t("Average calories")}</p>
            <p className="font-heading text-xl font-extrabold text-label-stone-900">
              {dash?.weekly?.estimate.avgDailyIntakeKcal?.toLocaleString(
                locale(),
              ) ?? "—"}
              <span className="text-xs font-bold text-label-stone-500">
                {t(" kcal")}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-label-stone-500">{t("Estimated burn")}</p>
            <p className="font-heading text-xl font-extrabold text-label-stone-900">
              {dash?.weekly?.estimate.blendedTdee.toLocaleString(locale()) ??
                "—"}
              <span className="text-xs font-bold text-label-stone-500">
                {" "}
                {t("kcal/day")}
              </span>
            </p>
          </div>
        </div>
      </section>

      {sheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-backdrop"
          onClick={() => setSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Add weight")}
            className="w-full max-w-[430px] rounded-t-[28px] bg-cream p-5 pb-8"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-xl font-bold text-label-stone-900">
              {t("Add weight")}
            </h2>
            <p className="mt-1 text-sm text-label-stone-500">
              {t("Weigh in at the same time each day for the smoothest trend.")}
            </p>
            <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-3">
              <input
                className="min-h-12 rounded-2xl border border-control-border bg-control px-4 text-lg text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
                type="number"
                inputMode="decimal"
                step="0.1"
                min="25"
                max="350"
                placeholder={t("kg")}
                value={weightText}
                onChange={(e) => setWeightText(e.target.value)}
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  type="submit"
                  disabled={saving || !weightText}
                  className="flex-1"
                >
                  {saving ? t("Saving…") : t("Save")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSheetOpen(false)}
                >
                  {t("Cancel")}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
