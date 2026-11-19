import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { DashboardToday, MetabolismHistoryResponse } from "@poshan/shared";
import { api } from "../../lib/api.ts";
import { locale, t, useLocale } from "../../i18n/index.ts";
import {
  lastNPoints,
  sparklinePath,
  sparklinePoints,
  weeklyChange,
  weeklySeries,
} from "./insight-series.ts";

/** One metabolism history per app session; it changes weekly at most. */
let historyCache: MetabolismHistoryResponse | null = null;

const W = 120;
const H = 36;
const PAD = 4;

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const path = sparklinePath(values, W, H, PAD);
  const points = sparklinePoints(values, W, H, PAD);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="insight-sparkline"
      aria-hidden="true"
    >
      {points.length === 1 ? (
        <circle cx={points[0].x} cy={points[0].y} r="3" fill={color} />
      ) : (
        <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function InsightCards({ dash }: { dash: DashboardToday | null }) {
  useLocale();
  const [history, setHistory] = useState<MetabolismHistoryResponse | null>(
    historyCache,
  );
  // Loaded after first paint; failures just leave the current-week value.
  useEffect(() => {
    if (historyCache) return;
    let cancelled = false;
    void api
      .getMetabolismHistory()
      .then((response) => {
        historyCache = response;
        if (!cancelled) setHistory(response);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const trendValues = dash ? lastNPoints(dash.trend, 7) : [];
  const burnSeries = history ? weeklySeries(history.estimates, 8) : [];
  const burnChange = weeklyChange(burnSeries);
  const burnNow = dash?.weekly?.estimate.blendedTdee ?? null;

  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">{t("Insights")}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Link to="/progress" className="card !p-4 insight-card">
          <p className="text-sm font-semibold text-muted">{t("Weight trend")}</p>
          <p className="text-xs text-muted">{t("Last 7 days")}</p>
          {trendValues.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              {t("Your trend appears after a few weigh-ins.")}
            </p>
          ) : (
            <>
              <Sparkline values={trendValues} color="var(--color-mint)" />
              <p className="font-heading text-2xl font-extrabold">
                {dash?.latestTrendKg ?? trendValues[trendValues.length - 1]}
                <span className="text-sm font-bold text-muted">{t(" kg")}</span>
              </p>
              {trendValues.length === 1 && (
                <p className="text-xs text-muted">
                  {t("Your trend appears after a few weigh-ins.")}
                </p>
              )}
            </>
          )}
        </Link>
        <Link to="/insights" className="card !p-4 insight-card">
          <p className="text-sm font-semibold text-muted">
            {t("Estimated burn")}
          </p>
          <p className="text-xs text-muted">{t("Weekly estimate")}</p>
          {burnNow === null ? (
            <p className="mt-2 text-sm text-muted">
              {t("Your estimate appears after a week of logging.")}
            </p>
          ) : (
            <>
              {burnSeries.length > 0 && (
                <Sparkline
                  values={burnSeries}
                  color="var(--color-calories)"
                />
              )}
              <p className="font-heading text-2xl font-extrabold">
                {burnNow.toLocaleString(locale())}
                <span className="text-sm font-bold text-muted">
                  {" "}
                  {t("kcal/day")}
                </span>
              </p>
              {burnChange !== null && (
                <p className="text-xs font-semibold text-muted">
                  {t("{{value1}} kcal vs last week", {
                    value1: `${burnChange >= 0 ? "+" : ""}${burnChange}`,
                  })}
                </p>
              )}
            </>
          )}
        </Link>
      </div>
    </section>
  );
}
