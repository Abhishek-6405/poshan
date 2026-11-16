import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Copy, Eye, ListChecks, ListCollapse, X } from "lucide-react";
import { api } from "../../lib/api.ts";
import { locale, t, useLocale } from "../../i18n/index.ts";
import { calendarDates, dateText, monthRange, shiftMonth, weekDates } from "./diary.ts";

export function DiarySheet({ title, onClose, returnFocus, children }: {
  title: string; onClose: () => void; returnFocus: HTMLElement | null; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    const previous = returnFocus ?? document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [returnFocus]);
  return (
    <dialog ref={dialog} className="diary-sheet" aria-labelledby="diary-sheet-title"
      onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="diary-sheet-content">
        <div className="diary-grab" aria-hidden="true" />
        <header><h2 id="diary-sheet-title">{title}</h2>
          <button type="button" aria-label={t("Close")} onClick={onClose}><X size={20} strokeWidth={1.75} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function DiaryDayMenu({ collapsed, hideTotals, onCollapse, onTotals, onCalendar, onSelectMeals, onCopyDay, onClose, returnFocus }: {
  collapsed: boolean; hideTotals: boolean; onCollapse: () => void; onTotals: () => void;
  onCalendar: () => void; onSelectMeals: () => void; onCopyDay: () => void;
  onClose: () => void; returnFocus: HTMLElement | null;
}) {
  useLocale();
  return (
    <DiarySheet title={t("Day menu")} onClose={onClose} returnFocus={returnFocus}>
      <button className="diary-menu-row" type="button" onClick={onCalendar}><CalendarDays size={20} strokeWidth={1.75} />{t("Show calendar")}</button>
      <button className="diary-menu-row" type="button" onClick={() => { onSelectMeals(); onClose(); }}>
        <ListChecks size={20} strokeWidth={1.75} />{t("Select meals")}
      </button>
      <button className="diary-menu-row" type="button" onClick={() => { onCopyDay(); onClose(); }}>
        <Copy size={20} strokeWidth={1.75} />{t("Copy day")}
      </button>
      <button className="diary-menu-row" type="button" aria-pressed={collapsed} onClick={() => { onCollapse(); onClose(); }}>
        <ListCollapse size={20} strokeWidth={1.75} />{collapsed ? t("Expand groups") : t("Collapse groups")}
      </button>
      <button className="diary-menu-row" type="button" aria-pressed={hideTotals} onClick={() => { onTotals(); onClose(); }}>
        <Eye size={20} strokeWidth={1.75} />{hideTotals ? t("Show group totals") : t("Hide group totals")}
      </button>
    </DiarySheet>
  );
}

export function DiaryCalendar({ date, today, onSelect, onClose, returnFocus }: {
  date: string; today: string; onSelect: (date: string) => void; onClose: () => void; returnFocus: HTMLElement | null;
}) {
  useLocale();
  const [month, setMonth] = useState(() => monthRange(date).from);
  const [result, setResult] = useState<{ month: string; tracked: Set<string>; failed: boolean } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const { from, to } = monthRange(month);
    void api.listMeals(from, to).then(({ meals }) => {
      if (!cancelled) setResult({ month, tracked: new Set(meals.filter((meal) => meal.items.length > 0).map((meal) => meal.localDate)), failed: false });
    }).catch(() => {
      if (!cancelled) setResult({ month, tracked: new Set(), failed: true });
    });
    return () => { cancelled = true; };
  }, [month]);
  const loaded = result?.month === month;
  return (
    <DiarySheet title={t("Show calendar")} onClose={onClose} returnFocus={returnFocus}>
      <div className="diary-week-heading">
        <button type="button" aria-label={t("Previous month")} onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={20} strokeWidth={1.75} /></button>
        <strong>{dateText(month, locale(), { month: "long", year: "numeric" })}</strong>
        <button type="button" aria-label={t("Next month")} disabled={shiftMonth(month, 1) > today}
          onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={20} strokeWidth={1.75} /></button>
      </div>
      <p className="text-xs text-muted">{t("Marked dates have logged meals.")}</p>
      <div className="diary-calendar" aria-busy={!loaded}>
        {weekDates(month).map((day) => <span key={day} aria-hidden="true">{dateText(day, locale(), { weekday: "narrow" })}</span>)}
        {calendarDates(month).map((day, index) => day === null ? <span key={`blank-${index}`} /> : (
          <button key={day} type="button" disabled={day > today} aria-pressed={day === date}
            aria-current={day === today ? "date" : undefined}
            data-tracked={loaded && result.tracked.has(day) ? "true" : undefined}
            aria-label={loaded && result.tracked.has(day) ? t("{{date}}: meals logged", { date: dateText(day, locale(), { dateStyle: "full" }) }) : dateText(day, locale(), { dateStyle: "full" })}
            onClick={() => { onSelect(day); onClose(); }}><span className="diary-calendar-circle">{dateText(day, locale(), { day: "numeric" })}</span></button>
        ))}
      </div>
      {!loaded && <p role="status" className="text-xs text-muted">{t("Loading…")}</p>}
      {loaded && result.failed && <p role="status" className="text-xs text-muted">{t("Could not load recent meals")}</p>}
    </DiarySheet>
  );
}
