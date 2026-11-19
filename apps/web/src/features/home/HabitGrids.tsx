import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { MealsListResponse, WeightListResponse } from "@poshan/shared";
import { api } from "../../lib/api.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { SwrCache } from "./home-cache.ts";
import {
  buildFoodGrid,
  buildWeighInGrid,
  lastNDates,
  thisWeekCount,
} from "./habit-grid.ts";

/** Focus and visibility refetches fire at most once every 10 seconds. */
const REVALIDATE_MS = 10_000;
/** Shared with the nutrition pager: one meals request per revalidation. */
const mealsCache = new SwrCache<MealsListResponse>(REVALIDATE_MS);
const weightCache = new SwrCache<WeightListResponse>(REVALIDATE_MS);

/** Call after logging a meal or weight so Home refetches on its next look. */
export function invalidateHomeCaches(): void {
  mealsCache.invalidate();
  weightCache.invalidate();
}

export type Loadable<T> = { data: T | null; failed: boolean };

/**
 * Stale-while-revalidate: cached data shows instantly, a refetch replaces it
 * on every mount and (throttled) when the tab regains focus or visibility.
 * A failed refetch keeps showing the cached data silently.
 */
function useSwr<T>(
  cache: SwrCache<T>,
  key: string,
  fetcher: () => Promise<T>,
): Loadable<T> {
  const [data, setData] = useState<T | null>(() => cache.get(key));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setData(cache.get(key));
    setFailed(false);
    const run = (force: boolean) =>
      void cache.revalidate(key, Date.now(), fetcher, force).then((fresh) => {
        if (cancelled) return;
        if (fresh !== null) {
          setData(fresh);
          setFailed(false);
        } else if (cache.get(key) === null) {
          setFailed(true);
        }
      });
    run(true);
    const onWake = () => {
      if (!document.hidden) run(false);
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
    // The module-level cache and api fetcher never change identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { data, failed };
}

/** The single meals request on Home: last 30 days, shared and revalidated. */
export function useMeals30(
  today: string,
  timezone: string,
): Loadable<MealsListResponse> & { from: string } {
  const dates = lastNDates(today, timezone, 30);
  const key = `${dates[0]}|${dates[29]}`;
  const state = useSwr(mealsCache, key, () =>
    api.listMeals(key.split("|")[0], key.split("|")[1]),
  );
  return { ...state, from: dates[0] };
}

function useWeights30(today: string, timezone: string): Loadable<WeightListResponse> {
  const dates = lastNDates(today, timezone, 30);
  const key = `${dates[0]}|${dates[29]}`;
  return useSwr(weightCache, key, () =>
    api.listWeight(key.split("|")[0], key.split("|")[1]),
  );
}

function DotGrid({
  title,
  to,
  grid,
  loading,
  failed,
}: {
  title: string;
  to: string;
  grid: boolean[] | null;
  loading: boolean;
  failed: boolean;
}) {
  useLocale();
  const week = grid ? thisWeekCount(grid) : 0;
  return (
    <Link to={to} className="card !p-4 habit-card">
      <p className="text-sm font-semibold text-muted">{title}</p>
      <p className="text-xs text-muted">{t("Last 30 days")}</p>
      {failed ? (
        <p role="status" className="mt-2 text-sm text-muted">
          {t("Could not load")}
        </p>
      ) : loading || !grid ? (
        <div className="habit-skeleton" aria-hidden="true" />
      ) : (
        <>
          <div
            className="habit-grid"
            role="img"
            aria-label={t("{{value1}}: {{value2}} of the last 7 days", {
              value1: title,
              value2: week,
            })}
          >
            {grid.map((done, index) => (
              <span
                key={index}
                className="habit-dot"
                data-done={done ? "true" : undefined}
                data-today={index === grid.length - 1 ? "true" : undefined}
              />
            ))}
          </div>
          <p className="mt-1 text-xs font-semibold text-muted">
                {t("{{value1}}/7 this week", { value1: week })}
              </p>
            </>
          )}
    </Link>
  );
}

export function HabitGrids({
  today,
  timezone,
}: {
  today: string;
  timezone: string;
}) {
  useLocale();
  const dates = lastNDates(today, timezone, 30);
  const meals = useMeals30(today, timezone);
  const weights = useWeights30(today, timezone);
  const foodGrid = meals.data ? buildFoodGrid(meals.data.meals, dates) : null;
  const weighGrid = weights.data
    ? buildWeighInGrid(weights.data.logs, dates)
    : null;
  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">{t("Habits")}</h2>
      <div className="grid grid-cols-2 gap-3">
        <DotGrid
          title={t("Weigh-in")}
          to="/progress"
          grid={weighGrid}
          loading={weights.data === null}
          failed={weights.failed}
        />
        <DotGrid
          title={t("Food logging")}
          to="/today"
          grid={foodGrid}
          loading={meals.data === null}
          failed={meals.failed}
        />
      </div>
    </section>
  );
}
