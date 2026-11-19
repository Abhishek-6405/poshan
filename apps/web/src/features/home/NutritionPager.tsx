import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { DashboardToday } from "@poshan/shared";
import { locale, t, useLocale } from "../../i18n/index.ts";
import { Thali } from "../../components/Thali.tsx";
import { useMeals30 } from "./HabitGrids.tsx";
import {
  barHeights,
  sumMealsByDate,
  weekAverages,
  weekDays,
  weekTotals,
} from "./nutrition-week.ts";

const PAGES = ["daily", "weekly"] as const;
type PageId = (typeof PAGES)[number];

export function NutritionPager({
  dash,
  loadError,
  today,
  timezone,
}: {
  dash: DashboardToday | null;
  loadError: string;
  today: string;
  timezone: string;
}) {
  useLocale();
  const [page, setPage] = useState<PageId>("daily");
  const pagerRef = useRef<HTMLDivElement>(null);
  const dailyRef = useRef<HTMLDivElement>(null);
  const weeklyRef = useRef<HTMLDivElement>(null);
  const [pagerHeight, setPagerHeight] = useState<number | null>(null);
  // Shares Home's single 30-day meals request; the week is the last 7 days.
  const meals30 = useMeals30(today, timezone);
  const dates = weekDays(today, timezone);
  const week = meals30.data
    ? meals30.data.meals.filter((meal) => meal.localDate >= dates[0])
    : null;
  const weekError = meals30.failed;

  function scrollToPage(next: PageId) {
    setPage(next);
    const pager = pagerRef.current;
    const index = PAGES.indexOf(next);
    pager?.scrollTo({
      left: index * pager.clientWidth,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }

  function onScroll() {
    const pager = pagerRef.current;
    if (!pager || pager.clientWidth === 0) return;
    const index = Math.round(pager.scrollLeft / pager.clientWidth);
    const next = PAGES[Math.max(0, Math.min(PAGES.length - 1, index))];
    if (next !== page) setPage(next);
  }

  // The card height follows the visible page instead of the tallest page.
  useEffect(() => {
    const active = page === "daily" ? dailyRef.current : weeklyRef.current;
    if (active) setPagerHeight(active.offsetHeight);
  });

  const day = dash?.day;
  const target = day?.targets ?? null;

  const byDate = week ? sumMealsByDate(week, dates) : null;
  const calorieValues = byDate ? dates.map((date) => byDate[date].energyKcal) : [];
  const heights = byDate
    ? barHeights(calorieValues, target?.caloriesKcal ?? null)
    : [];
  const totals = byDate ? weekTotals(byDate) : null;
  const averages = byDate ? weekAverages(byDate) : null;
  const weekEmpty = totals !== null && totals.energyKcal === 0;

  return (
    <section
      className="card"
      role="region"
      aria-roledescription={t("carousel")}
      aria-label={t("Daily nutrition")}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold" aria-live="polite">
          {page === "daily" ? t("Today's thali") : t("This week")}
        </h2>
        <Link
          className="flex min-h-11 items-center font-semibold text-mango-deep"
          to="/today"
        >
          {t("Details")}
        </Link>
      </div>
      <div
        className="nutrition-pager"
        ref={pagerRef}
        onScroll={onScroll}
        style={pagerHeight === null ? undefined : { height: pagerHeight }}
      >
        <div
          className="nutrition-page"
          ref={dailyRef}
          role="group"
          aria-label={t("Today")}
          aria-hidden={page !== "daily"}
          inert={page !== "daily"}
        >
          {dash && day ? (
            <Thali day={day} />
          ) : (
            <p role="status">{loadError || t("Loading your thali…")}</p>
          )}
        </div>
        <div
          className="nutrition-page"
          ref={weeklyRef}
          role="group"
          aria-label={t("This week")}
          aria-hidden={page !== "weekly"}
          inert={page !== "weekly"}
        >
          {weekError ? (
            <p role="status" className="text-sm text-muted">
              {t("Could not load your week.")}
            </p>
          ) : !byDate ? (
            <div className="nutrition-week-skeleton" aria-hidden="true" />
          ) : (
            <>
              <div
                className="nutrition-week-bars"
                role="img"
                aria-label={t("Calories for the last 7 days")}
              >
                {dates.map((date, index) => (
                  <div
                    key={date}
                    className="nutrition-week-day"
                    data-today={date === today ? "true" : undefined}
                  >
                    <span className="nutrition-week-bar" aria-hidden="true">
                      <span style={{ height: `${heights[index] * 100}%` }} />
                    </span>
                    <span aria-hidden="true">
                      {new Intl.DateTimeFormat(locale(), {
                        weekday: "narrow",
                        timeZone: "UTC",
                      }).format(new Date(`${date}T12:00:00Z`))}
                    </span>
                  </div>
                ))}
              </div>
              {weekEmpty ? (
                <p className="mt-2 text-sm text-muted">
                  {t("Log a few meals to see your week.")}
                </p>
              ) : (
                <>
                  <div className="nutrition-numbers">
                    <div>
                      <p className="text-sm font-semibold text-muted">
                        {t("Week total")}
                      </p>
                      <p className="font-heading text-2xl font-extrabold">
                        {Math.round(totals!.energyKcal).toLocaleString(locale())}
                        <span className="text-sm font-bold text-muted">
                          {t(" kcal")}
                        </span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-muted">
                        {t("Daily average")}
                      </p>
                      <p className="font-heading text-2xl font-extrabold">
                        {averages!.energyKcal.toLocaleString(locale())}
                        <span className="text-sm font-bold text-muted">
                          {t(" kcal")}
                        </span>
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-muted">
                    {t("Average {{protein}}P · {{fat}}F · {{carbs}}C g/day", {
                      protein: averages!.proteinG,
                      fat: averages!.fatG,
                      carbs: averages!.carbsG,
                    })}
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className="nutrition-pager-controls">
        <button
          type="button"
          aria-label={t("Previous page")}
          disabled={page === PAGES[0]}
          onClick={() => scrollToPage(PAGES[Math.max(0, PAGES.indexOf(page) - 1)])}
        >
          <ChevronLeft size={18} strokeWidth={1.75} />
        </button>
        {PAGES.map((id) => (
          <button
            key={id}
            type="button"
            className="nutrition-dot"
            aria-label={id === "daily" ? t("Today") : t("This week")}
            aria-pressed={page === id}
            onClick={() => scrollToPage(id)}
          />
        ))}
        <button
          type="button"
          aria-label={t("Next page")}
          disabled={page === PAGES[PAGES.length - 1]}
          onClick={() =>
            scrollToPage(
              PAGES[Math.min(PAGES.length - 1, PAGES.indexOf(page) + 1)],
            )
          }
        >
          <ChevronRight size={18} strokeWidth={1.75} />
        </button>
      </div>
    </section>
  );
}
