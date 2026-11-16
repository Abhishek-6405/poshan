import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { locale, t, useLocale } from "../../i18n/index.ts";
import { DiarySheet } from "./DiaryDayMenu.tsx";
import { calendarDates, dateText, monthRange, shiftMonth, weekDates } from "./diary.ts";

/**
 * Month-grid picker for the copy target date. Only past dates and today can
 * be picked: copying into the future would award XP for logging that has not
 * happened yet.
 */
export function DiaryCopySheet({ date, today, onPick, onClose, returnFocus }: {
  date: string; today: string; onPick: (date: string) => void;
  onClose: () => void; returnFocus: HTMLElement | null;
}) {
  useLocale();
  const [month, setMonth] = useState(() => monthRange(date).from);
  return (
    <DiarySheet title={t("Pick date")} onClose={onClose} returnFocus={returnFocus}>
      <div className="diary-week-heading">
        <button type="button" aria-label={t("Previous month")} onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft size={20} strokeWidth={1.75} />
        </button>
        <strong>{dateText(month, locale(), { month: "long", year: "numeric" })}</strong>
        <button type="button" aria-label={t("Next month")} disabled={shiftMonth(month, 1) > today}
          onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight size={20} strokeWidth={1.75} />
        </button>
      </div>
      <p className="text-xs text-muted">{t("Meals keep their time of day on the new date.")}</p>
      <div className="diary-calendar">
        {weekDates(month).map((day) => (
          <span key={day} aria-hidden="true">{dateText(day, locale(), { weekday: "narrow" })}</span>
        ))}
        {calendarDates(month).map((day, index) => day === null ? <span key={`blank-${index}`} /> : (
          <button key={day} type="button" disabled={day > today} aria-pressed={day === date}
            aria-current={day === today ? "date" : undefined}
            aria-label={dateText(day, locale(), { dateStyle: "full" })}
            onClick={() => { onPick(day); onClose(); }}>
            <span className="diary-calendar-circle">{dateText(day, locale(), { day: "numeric" })}</span>
          </button>
        ))}
      </div>
    </DiarySheet>
  );
}
