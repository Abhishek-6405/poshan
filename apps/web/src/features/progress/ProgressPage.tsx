import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale, locale } from "../../i18n/index.ts";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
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
  type WeightListResponse,
} from "@poshan/shared";
import { api } from "../../lib/api.ts";
import { formatDayLabel, todayIn, useTimezone } from "../../lib/day.ts";
import { useToastStore } from "../../lib/toast.ts";
import { announceRewards } from "../../lib/rewards.ts";

const RANGE_DAYS = 90;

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

export function ProgressPage() {
  useLocale();
  const timezone = useTimezone();
  const showToast = useToastStore((s) => s.show);
  const today = todayIn(timezone);
  const [data, setData] = useState<WeightListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [weightText, setWeightText] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api
      .listWeight(addDays(today, -(RANGE_DAYS - 1)), today)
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

  const points = data?.trend ?? [];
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
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-lg font-semibold text-stone-900">
              {t("Weight trend")}
            </h2>
            <p className="text-sm text-stone-500">
              {t("Dots are weigh-ins; the line is your smoothed trend.")}
            </p>
          </div>
          {data?.latestTrendKg ? (
            <p className="text-right">
              <span className="block text-sm text-stone-500">{t("Trend")}</span>
              <span className="text-2xl font-semibold text-emerald-700">
                {data.latestTrendKg} {t(" kg")}
              </span>
            </p>
          ) : null}
        </div>
        <div
          className="mt-4 h-64"
          aria-label={t("Weight trend chart")}
          role="img"
        >
          {!data ? (
            <p className="text-stone-600">{t("Loading…")}</p>
          ) : points.length === 0 ? (
            <p className="text-stone-600">
              {t("Add your first weigh-in to see your trend.")}
            </p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={points}
                margin={{ top: 8, right: 8, bottom: 0, left: -8 }}
              >
                <CartesianGrid stroke="#f5f5f4" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={shortDate}
                  tick={{ fontSize: 12, fill: "#78716c" }}
                  minTickGap={24}
                />
                <YAxis
                  domain={["dataMin - 1", "dataMax + 1"]}
                  tick={{ fontSize: 12, fill: "#78716c" }}
                  tickFormatter={(v: number) => v.toFixed(0)}
                  width={40}
                />
                <Tooltip
                  labelFormatter={(label) => shortDate(String(label))}
                  formatter={(value, key) => [
                    `${Number(value).toFixed(1)} kg`,
                    key === "trendKg" ? "Trend" : "Weigh-in",
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="trendKg"
                  stroke="#059669"
                  strokeWidth={3}
                  dot={false}
                  isAnimationActive
                />
                <Scatter dataKey="weightKg" fill="#f59e0b" />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <form
        onSubmit={onSubmit}
        className="flex flex-col gap-3 rounded-3xl bg-white/85 p-5 shadow-sm ring-1 ring-amber-100"
      >
        <label className="flex flex-col gap-1.5">
          <span className="font-semibold text-stone-900">
            {t("Add weight")}
          </span>
          <span className="text-sm text-stone-500">
            {t("Weigh in at the same time each day for the smoothest trend.")}
          </span>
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
          />
        </label>
        <button
          type="submit"
          disabled={saving || !weightText}
          className="min-h-12 rounded-2xl bg-amber-600 px-4 py-3 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
        >
          {saving ? t("Saving…") : t("Add weight")}
        </button>
      </form>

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
                  className="min-h-9 rounded-xl px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                  {t("Remove")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
