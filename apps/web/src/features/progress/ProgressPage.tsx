import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale, locale } from "../../i18n/index.ts";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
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
  const axis = sparse
    ? null
    : weightAxis(
        points.flatMap((point) =>
          point.weightKg === null
            ? [point.trendKg]
            : [point.trendKg, point.weightKg],
        ),
      );
  const last = trend.at(-1);
  const weekAgo = addDays(today, -7);
  const pastWeek = trend.filter((point) => point.date <= weekAgo).at(-1);
  const weekChange =
    last && pastWeek && trend.length >= 2
      ? last.trendKg - pastWeek.trendKg
      : null;
  const changeText =
    weekChange === null
      ? null
      : `${weekChange >= 0 ? "+" : ""}${weekChange.toFixed(1)}`;
  const recentLogs = [...(data?.logs ?? [])].reverse().slice(0, 10);

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col gap-4 px-4 py-8 pb-24">
      <Link to="/stories" className="min-h-11 py-2 font-bold text-mango-deep">
        {t("My stories")}
      </Link>
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight text-stone-900">
          {t("Progress")}
        </h1>
        <Link
          to="/"
          className="min-h-11 rounded-2xl px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50"
        >
          {t("← Home")}
        </Link>
      </div>

      <section className="rounded-3xl bg-white/85 p-5 shadow-sm ring-1 ring-amber-100">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-stone-500">{t("Trend")}</p>
            <p className="font-heading text-4xl font-extrabold leading-tight text-stone-900">
              {data?.latestTrendKg ?? "—"}
              <span className="text-lg font-bold text-stone-500">
                {t(" kg")}
              </span>
            </p>
            {changeText !== null && (
              <p className="text-sm font-semibold text-emerald-600">
                {t("{{value1}} kg this week", { value1: changeText })}
              </p>
            )}
          </div>
          <p className="text-right text-sm text-stone-500">
            {t("Dots are weigh-ins; the line is your smoothed trend.")}
          </p>
        </div>
        <div
          role="group"
          aria-label={t("Range")}
          className="mt-4 flex flex-wrap gap-2"
        >
          {RANGES.map((entry) => (
            <Chip
              key={entry.key}
              selected={range === entry.key}
              onClick={() => setRange(entry.key)}
              className="text-sm"
            >
              {t(entry.key)}
            </Chip>
          ))}
        </div>
        <div
          className="mt-4 h-56"
          aria-label={t("Weight trend chart")}
          role="img"
        >
          {!data ? (
            <p className="text-stone-600">{t("Loading…")}</p>
          ) : sparse ? (
            <div className="relative h-full">
              <svg
                viewBox="0 0 320 150"
                className="h-full w-full"
                aria-hidden="true"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="ghost-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2F8F6F" stopOpacity="0.1" />
                    <stop offset="100%" stopColor="#2F8F6F" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M12 108 C 70 100, 110 84, 160 76 S 268 56, 308 48 L 308 150 L 12 150 Z"
                  fill="url(#ghost-fill)"
                />
                <path
                  d="M12 108 C 70 100, 110 84, 160 76 S 268 56, 308 48"
                  fill="none"
                  stroke="#CDE5D9"
                  strokeWidth="3"
                  strokeDasharray="7 7"
                  strokeLinecap="round"
                />
                {points.length > 0 && (
                  <circle cx="160" cy="76" r="5" fill="#F6A93B" />
                )}
              </svg>
              <p className="absolute inset-x-4 top-1 text-center text-sm font-semibold text-stone-600">
                {points.length === 0
                  ? t("Add your first weigh-in to see your trend.")
                  : t("Your trend appears after a few weigh-ins.")}
              </p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={points}
                margin={{ top: 8, right: 8, bottom: 0, left: -8 }}
              >
                <defs>
                  <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2F8F6F" stopOpacity="0.16" />
                    <stop offset="100%" stopColor="#2F8F6F" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#f5f5f4" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={shortDate}
                  tick={{ fontSize: 12, fill: "#78716c" }}
                  minTickGap={24}
                />
                <YAxis
                  domain={axis!.domain}
                  ticks={axis!.ticks}
                  tick={{ fontSize: 12, fill: "#78716c" }}
                  tickFormatter={(v: number) => v.toFixed(axis!.decimals)}
                  width={44}
                />
                <Tooltip
                  labelFormatter={(label) => shortDate(String(label))}
                  formatter={(value, key) => [
                    `${Number(value).toFixed(1)} kg`,
                    key === "trendKg" ? t("Trend") : t("Weigh-in"),
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="trendKg"
                  stroke="none"
                  fill="url(#trend-fill)"
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="trendKg"
                  stroke="#059669"
                  strokeWidth={3}
                  dot={false}
                  isAnimationActive={false}
                />
                <Scatter dataKey="weightKg" fill="#f59e0b" fillOpacity={0.5} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-white/85 p-4 shadow-sm ring-1 ring-amber-100">
          <p className="text-sm font-semibold text-stone-500">{t("Trend")}</p>
          <p className="font-heading text-2xl font-extrabold text-stone-900">
            {data?.latestTrendKg ?? "—"}
            <span className="text-sm font-bold text-stone-500">
              {t(" kg")}
            </span>
          </p>
        </div>
        <div className="rounded-3xl bg-white/85 p-4 shadow-sm ring-1 ring-amber-100">
          <p className="text-sm font-semibold text-stone-500">{t("Change")}</p>
          <p className="font-heading text-2xl font-extrabold text-stone-900">
            {changeText ?? "—"}
            <span className="text-sm font-bold text-stone-500">
              {t(" kg")}
            </span>
          </p>
        </div>
        <div className="rounded-3xl bg-white/85 p-4 shadow-sm ring-1 ring-amber-100">
          <p className="text-sm font-semibold text-stone-500">
            {t("Average calories")}
          </p>
          <p className="font-heading text-2xl font-extrabold text-stone-900">
            {dash?.weekly?.estimate.avgDailyIntakeKcal?.toLocaleString(
              locale(),
            ) ?? "—"}
            <span className="text-sm font-bold text-stone-500">
              {t(" kcal")}
            </span>
          </p>
        </div>
        <div className="rounded-3xl bg-white/85 p-4 shadow-sm ring-1 ring-amber-100">
          <p className="text-sm font-semibold text-stone-500">
            {t("Estimated burn")}
          </p>
          <p className="font-heading text-2xl font-extrabold text-stone-900">
            {dash?.weekly?.estimate.blendedTdee.toLocaleString(locale()) ??
              "—"}
            <span className="text-sm font-bold text-stone-500">
              {" "}
              {t("kcal/day")}
            </span>
          </p>
        </div>
      </div>

      <Button onClick={() => setSheetOpen(true)} className="w-full">
        <span className="flex items-center justify-center gap-2">
          <Plus size={20} aria-hidden="true" />
          {t("Log weight")}
        </span>
      </Button>

      {error ? (
        <p className="text-sm text-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}

      {recentLogs.length > 0 ? (
        <section className="rounded-3xl bg-white/85 p-5 shadow-sm ring-1 ring-amber-100">
          <h2 className="text-lg font-semibold text-stone-900">
            {t("Recent weigh-ins")}
          </h2>
          <ul className="mt-3 flex flex-col gap-2">
            {recentLogs.map((log) => (
              <li
                key={log.id}
                className="flex items-center justify-between rounded-2xl bg-stone-50 px-3 py-2 ring-1 ring-stone-200"
              >
                <span className="text-stone-800">
                  {formatDayLabel(log.localDate, today)}
                  {` · ${log.weightKg} kg`}
                </span>
                <button
                  type="button"
                  onClick={() => void remove(log.id)}
                  className="min-h-9 rounded-xl px-3 text-sm font-semibold text-stone-600 hover:bg-stone-100"
                >
                  {t("Remove")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {sheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40"
          onClick={() => setSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Add weight")}
            className="w-full max-w-[430px] rounded-t-[28px] bg-cream p-5 pb-8"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-xl font-bold text-stone-900">
              {t("Add weight")}
            </h2>
            <p className="mt-1 text-sm text-stone-500">
              {t("Weigh in at the same time each day for the smoothest trend.")}
            </p>
            <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-3">
              <input
                className="min-h-12 rounded-2xl border border-stone-200 bg-white px-4 text-lg text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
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
