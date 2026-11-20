import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { DaySummary } from "@poshan/shared";
import { api } from "../../lib/api.ts";
import { locale, t, useLocale } from "../../i18n/index.ts";
import { caloriePercent, dateText, shiftDate, weekDates, weekStart } from "./diary.ts";

export function DiaryWeekStrip({ date, today, timezone, onSelect, currentDay }: {
  date: string; today: string; timezone: string; onSelect: (date: string) => void;
  currentDay: DaySummary | null;
}) {
  useLocale();
  const [week, setWeek] = useState(() => weekStart(date));
  const [cache, setCache] = useState<Record<string, (DaySummary | null)[]>>({});
  useEffect(() => { setWeek(weekStart(date)); }, [date]);
  const key = `${timezone}|${week}`;
  const summaries = cache[key];
  useEffect(() => {
    if (!currentDay || currentDay.timezone !== timezone) return;
    const currentKey = `${timezone}|${weekStart(currentDay.date)}`;
    setCache((previous) => {
      const days = previous[currentKey];
      if (!days) return previous;
      const index = weekDates(currentDay.date).indexOf(currentDay.date);
      if (days[index] === currentDay) return previous;
      const updated = [...days];
      updated[index] = currentDay;
      return { ...previous, [currentKey]: updated };
    });
  }, [currentDay, timezone, summaries]);
  useEffect(() => {
    let cancelled = false;
    if (!summaries) {
      void Promise.allSettled(weekDates(week).map((day) => api.getDay(day))).then((results) => {
        if (!cancelled) setCache((previous) => ({ ...previous,
          [key]: results.map((result) => result.status === "fulfilled" ? result.value : null),
        }));
      });
    }
    return () => { cancelled = true; };
  }, [key, week, summaries]);
  return (
    <section className="diary-week" aria-label={t("Week")} aria-busy={!summaries}>
      <div className="diary-week-heading">
        <button type="button" aria-label={t("Previous week")} onClick={() => setWeek(shiftDate(week, -7))}>
          <ChevronLeft size={20} strokeWidth={1.75} />
        </button>
        <span>{dateText(week, locale(), { day: "numeric", month: "short" })}</span>
        <button type="button" aria-label={t("Next week")} disabled={shiftDate(week, 7) > today}
          onClick={() => setWeek(shiftDate(week, 7))}>
          <ChevronRight size={20} strokeWidth={1.75} />
        </button>
      </div>
      <div className="diary-week-days">
        {weekDates(week).map((day, index) => {
          const summary = currentDay?.date === day && currentDay.timezone === timezone ? currentDay : summaries?.[index];
          const percent = summary ? caloriePercent(summary.totals.energyKcal, summary.targets?.caloriesKcal) : null;
          const label = dateText(day, locale(), { dateStyle: "full" });
          return (
            <button key={day} type="button" disabled={day > today} aria-pressed={day === date}
              aria-current={day === today ? "date" : undefined}
              aria-label={percent === null ? t("{{date}}: calorie progress unavailable", { date: label })
                : t("{{date}}: {{percent}}% of calorie target", { date: label, percent: Math.round(percent) })}
              onClick={() => onSelect(day)}>
              <span>{dateText(day, locale(), { weekday: "narrow" })}</span>
              <span className="diary-day-ring">
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <circle cx="20" cy="20" r="17" pathLength="100" />
                  {percent !== null && <circle cx="20" cy="20" r="17" pathLength="100"
                    strokeDasharray={`${Math.min(100, percent)} 100`} className="diary-day-ring-fill" />}
                </svg>
                <strong>{dateText(day, locale(), { day: "numeric" })}</strong>
              </span>
            </button>
          );
        })}
      </div>
      {!summaries && <p role="status" className="text-xs text-muted">{t("Loading…")}</p>}
      {summaries?.some((day) => day === null) && <p role="status" className="text-xs text-muted">{t("Could not load this day")}</p>}
    </section>
  );
}
