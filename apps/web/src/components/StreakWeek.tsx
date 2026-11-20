import { t, useLocale, locale } from "../i18n/index.ts";
import { Check, Flame, Snowflake } from "lucide-react";
import type { StreakSummary } from "@poshan/shared";
export function StreakWeek({ streak }: { streak: StreakSummary }) {
  useLocale();
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Flame size={20} className="text-mango-deep" />
          {streak.current}
          {t("-day streak")}
        </h2>
        <span className="flex items-center gap-1 text-sm text-info">
          <Snowflake size={16} />
          {streak.freezesAvailable} {t(" freezes saved")}
        </span>
      </div>
      <ol className="mt-3 grid grid-cols-7 gap-1">
        {streak.lastSevenDays.map((day) => (
          <li key={day.date} className="flex flex-col items-center gap-1">
            <span
              title={`${day.date}: ${t(day.mark)}`}
              className={`flex size-9 items-center justify-center rounded-full ${day.mark === "logged" ? "bg-mango text-toast-action-foreground" : day.mark === "frozen" ? "bg-info-wash text-info" : "border-2 border-dashed border-border"}`}
            >
              {day.mark === "logged" ? (
                <Check size={16} />
              ) : day.mark === "frozen" ? (
                <Snowflake size={16} />
              ) : null}
            </span>
            <span className="text-xs text-muted">
              {new Date(`${day.date}T00:00:00Z`).toLocaleDateString(locale(), {
                weekday: "narrow",
                timeZone: "UTC",
              })}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-muted">{t(streak.message)}</p>
    </div>
  );
}
