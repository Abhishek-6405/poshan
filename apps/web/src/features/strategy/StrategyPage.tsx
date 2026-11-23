import type { DashboardToday } from "@poshan/shared";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { locale, t, useLocale } from "../../i18n/index.ts";
import { api, useAuthStore } from "../../lib/api.ts";
import { currentWeekDates, goalLabelKey, nextWeeklyUpdate, weekTargetPills } from "./strategy-week.ts";

function calendarDate(date: string) {
  return new Date(`${date}T00:00:00Z`);
}

function WeeklyUpdate({ date, timezone, goal }: { date: string; timezone: string; goal: string }) {
  const next = nextWeeklyUpdate(date, timezone);
  const days = next.daysUntil === 1 ? t("1 day") : t("{{value1}} days", { value1: next.daysUntil });
  const nextDate = new Intl.DateTimeFormat(locale(), {
    month: "short", day: "numeric", timeZone: "UTC",
  }).format(calendarDate(next.date));

  return (
    <section className="card strategy-update">
      <div
        className="strategy-ring"
        role="img"
        aria-label={t("{{value1}} until the next weekly update", { value1: days })}
      >
        <svg viewBox="0 0 180 180" aria-hidden="true">
          <circle className="strategy-ring-track" cx="90" cy="90" r="85" />
          {next.daysUntil < 7 && (
            <circle className="strategy-ring-fill" cx="90" cy="90" r="85" pathLength="7"
              strokeDasharray={`${7 - next.daysUntil} 7`} transform="rotate(-90 90 90)" />
          )}
        </svg>
        <div aria-hidden="true">
          <strong>{days}</strong>
          <span>{t("until next weekly update")}</span>
        </div>
      </div>
      <dl className="strategy-chips">
        <div><dt>{t("Goal")}</dt><dd>{goal}</dd></div>
        <div><dt>{t("Weekly update")}</dt><dd><time dateTime={next.date}>{nextDate}</time></dd></div>
      </dl>
    </section>
  );
}

function DailyTargets({ targets }: { targets: NonNullable<DashboardToday["day"]["targets"]> }) {
  return (
    <dl className="strategy-macros">
      <div><dt>{t("Calories (kcal)")}</dt><dd>{targets.caloriesKcal.toLocaleString(locale())}</dd></div>
      <div><dt>{t("Protein (g)")}</dt><dd>{targets.proteinG.toLocaleString(locale())}</dd></div>
      <div><dt>{t("Carbs (g)")}</dt><dd>{targets.carbsG.toLocaleString(locale())}</dd></div>
      <div><dt>{t("Fat (g)")}</dt><dd>{targets.fatG.toLocaleString(locale())}</dd></div>
    </dl>
  );
}

function WeeklyTargets({ dash, goal }: { dash: DashboardToday; goal: string }) {
  const { day, weekly } = dash;
  const pills = weekTargetPills(weekly?.target ?? null, currentWeekDates(day.date));
  const weekday = new Intl.DateTimeFormat(locale(), { weekday: "narrow", timeZone: "UTC" });
  const fullDate = new Intl.DateTimeFormat(locale(), { dateStyle: "full", timeZone: "UTC" });

  return (
    <section className="card strategy-section">
      <p className="text-sm text-muted">{t("In Progress")}</p>
      <h2>{goal}</h2>
      <p className="text-sm text-muted">{t("This week")}</p>
      {pills.length > 0 ? (
        <>
          <ol className="strategy-week">
            {pills.map(({ date, caloriesKcal, proteinG }) => (
              <li key={date} aria-current={date === day.date ? "date" : undefined}>
                <time dateTime={date} aria-label={fullDate.format(calendarDate(date))}>
                  <span>{weekday.format(calendarDate(date))}</span>
                  <strong>{Number(date.slice(-2))}</strong>
                </time>
                <span>{caloriesKcal}</span>
                <span>{proteinG}</span>
              </li>
            ))}
          </ol>
          <p className="strategy-legend text-xs text-muted">
            <span>{t("Calories (kcal)")}</span>
            <span>{t("Protein (g)")}</span>
          </p>
          <p className="text-sm text-muted">{t("Your daily targets are the same each day this week.")}</p>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">{t("Your plan updates after your first weigh-in and a few days of logging.")}</p>
          {day.targets && (
            <>
              <h3>{t("Current daily targets")}</h3>
              <DailyTargets targets={day.targets} />
            </>
          )}
        </>
      )}
    </section>
  );
}

export function StrategyPage() {
  useLocale();
  const me = useAuthStore((state) => state.me);
  const [dash, setDash] = useState<DashboardToday | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    // Wait for the development StrictMode cleanup before starting the request.
    void Promise.resolve().then(async () => {
      if (!active) return;
      try {
        const data = await api.getDashboard();
        if (active) setDash(data);
      } catch {
        if (active) setFailed(true);
      }
    });
    return () => { active = false; };
  }, []);

  const goal = me?.activeGoal ? t(goalLabelKey[me.activeGoal.type]) : t("Not set");
  const maintenance = dash?.weekly?.estimate.blendedTdee;
  const explanation = dash?.weekly?.target.explanation ?? me?.currentTarget?.explanation;

  return (
    <main className="app-page strategy-page">
      <header className="shell-page-header"><h1>{t("Strategy")}</h1></header>
      {dash ? (
        <>
          <WeeklyUpdate date={dash.day.date} timezone={dash.day.timezone} goal={goal} />
          {me?.settings.gentleMode ? (
            <p className="card text-muted">{t("Take it one day at a time and focus on the habits that feel right for you.")}</p>
          ) : (
            <>
              <WeeklyTargets dash={dash} goal={goal} />
              <section className="card strategy-section">
                <h2>{t("Plan summary")}</h2>
                <dl className="strategy-maintenance">
                  <dt>{t("Maintenance estimate")}</dt>
                  <dd>{maintenance === undefined ? t("Not available yet") : (
                    <>{maintenance.toLocaleString(locale())} {t("kcal/day")}</>
                  )}</dd>
                </dl>
                {dash.day.targets && (
                  <>
                    <h3>{t("Current daily targets")}</h3>
                    <DailyTargets targets={dash.day.targets} />
                  </>
                )}
                {explanation && (
                  <details className="strategy-explanation">
                    <summary>{t("How is this calculated?")}</summary>
                    <p className="text-sm text-muted">{t(explanation
                      .replace("Your recent logs looked unusual, so we used", "For this update, we used")
                      .replace("Next week's target is", "This week's target is"))}</p>
                  </details>
                )}
              </section>
            </>
          )}
        </>
      ) : failed ? (
        <p className="card text-muted" role="status">{t("Your strategy could not load right now. Please try again later.")}</p>
      ) : (
        <section className="card strategy-loading" role="status">
          <span className="sr-only">{t("Loading…")}</span>
          <div aria-hidden="true" />
        </section>
      )}
      <Link to="/profile" className="card strategy-change-goal">
        {t("Change goal")}<ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" />
      </Link>
    </main>
  );
}
