import { FoodIcon } from "../../components/FoodIcon.tsx";
import { ChevronLeft, ChevronRight, Menu, Zap } from "lucide-react";
import { errorMessage, foodName } from "../../i18n/index.ts";
import { t, useLocale, locale } from "../../i18n/index.ts";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  addDays,
  type DaySummary,
  type MealItem,
  type MealLog,
} from "@poshan/shared";
import { DayProgress } from "../../components/DayProgress.tsx";
import { api } from "../../lib/api.ts";
import {
  MEAL_TYPE_LABELS,
  currentMealType,
  formatDayLabel,
  todayIn,
  useTimezone,
} from "../../lib/day.ts";
import { unitLabel } from "../../lib/labels.ts";
import { cheer, useToastStore } from "../../lib/toast.ts";
import { announceRewards } from "../../lib/rewards.ts";
import { TextLogBox } from "./TextLogBox.tsx";
import { DiaryWeekStrip } from "./DiaryWeekStrip.tsx";
import { DiaryCalendar, DiaryDayMenu } from "./DiaryDayMenu.tsx";
import { mealGroups, mealTime } from "./diary.ts";

const UNDO_MS = 5000;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function TodayPage() {
  useLocale();
  const timezone = useTimezone();
  const today = todayIn(timezone);
  const [tab, setTab] = useState<"day" | "recent">("day");
  const [date, setDate] = useState(today);

  return (
    <main className="diary-page mx-auto flex min-h-svh w-full max-w-lg flex-col gap-4 px-4 py-8 pb-24">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight text-label-stone-900">
          {t("Food log")}
        </h1>
        <Link
          to="/"
          className="min-h-11 rounded-2xl px-3 py-2 text-sm font-semibold text-label-amber-800 hover:bg-tint-amber-50"
        >
          {t("← Home")}
        </Link>
      </div>
      <div
        className="grid grid-cols-2 gap-1 rounded-2xl bg-surface/70 p-1 ring-1 ring-line-amber-100"
        role="tablist"
      >
        {(
          [
            ["day", "Day"],
            ["recent", "Recent"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 rounded-xl text-sm font-semibold transition ${
              tab === id
                ? "bg-indicator-amber-500 text-primary-foreground"
                : "text-label-stone-700 hover:bg-tint-amber-50"
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {tab === "day" ? (
        <DayView date={date} setDate={setDate} today={today} />
      ) : (
        <RecentView today={today} />
      )}
    </main>
  );
}

function DayView({
  date,
  setDate,
  today,
}: {
  date: string;
  setDate: (d: string) => void;
  today: string;
}) {
  useLocale();
  const timezone = useTimezone();
  const [menuOpen, setMenuOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [hideTotals, setHideTotals] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const selectedDate = useRef(date);
  selectedDate.current = date;
  const showToast = useToastStore((s) => s.show);
  const [loadedDay, setDay] = useState<DaySummary | null>(null);
  const day = loadedDay?.date === date && loadedDay.timezone === timezone ? loadedDay : null;
  const loadVersion = useRef(0);
  function acceptDay(value: DaySummary) {
    if (value.date === selectedDate.current) {
      loadVersion.current += 1;
      setDay(value);
    }
  }
  const [error, setError] = useState<string | null>(null);
  const [hiddenItems, setHiddenItems] = useState<Set<string>>(new Set());
  const pending = useRef(new Map<string, number>());

  useEffect(() => {
    let cancelled = false;
    const version = ++loadVersion.current;
    setError(null);
    void api.getDay(date).then((res) => {
      if (!cancelled && version === loadVersion.current) setDay(res);
    }).catch((err: unknown) => {
      if (!cancelled && version === loadVersion.current) setError(errorText(err, t("Could not load this day")));
    });
    return () => { cancelled = true; };
  }, [date, timezone]);

  useEffect(() => {
    const timers = pending.current;
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  function unhide(itemId: string) {
    setHiddenItems((prev) => {
      const next = new Set(prev);
      next.delete(itemId);
      return next;
    });
  }

  /** Hide right away, save after a few seconds unless the user taps Undo. */
  function removeItem(meal: MealLog, item: MealItem) {
    setHiddenItems((prev) => new Set(prev).add(item.id));
    const commit = async () => {
      pending.current.delete(item.id);
      try {
        const res = await api.updateMeal(meal.id, { removeItemIds: [item.id] });
        acceptDay(res.day);
      } catch (err) {
        setError(errorText(err, t("Could not remove that item")));
      } finally {
        unhide(item.id);
      }
    };
    pending.current.set(
      item.id,
      window.setTimeout(() => void commit(), UNDO_MS),
    );
    showToast(
      {
        message: t("Removed {{value1}}", { value1: item.name }),
        actionLabel: "Undo",
        onAction: () => {
          window.clearTimeout(pending.current.get(item.id));
          pending.current.delete(item.id);
          unhide(item.id);
        },
      },
      UNDO_MS,
    );
  }

  async function toggleIncomplete(incomplete: boolean) {
    try {
      acceptDay(await api.setDayIncomplete(date, incomplete));
    } catch (err) {
      setError(errorText(err, t("Could not update this day")));
    }
  }

  async function changeQuantity(
    meal: MealLog,
    item: MealItem,
    quantity: number,
  ) {
    try {
      const res = await api.updateMeal(meal.id, {
        items: [{ id: item.id, quantity }],
      });
      acceptDay(res.day);
    } catch (err) {
      setError(errorText(err, t("Could not update that item")));
    }
  }

  return (
    <>
      <div className="diary-date-header">
        <button type="button" onClick={() => setDate(addDays(date, -1))} aria-label={t("Previous day")}>
          <ChevronLeft size={20} strokeWidth={1.75} />
        </button>
        <span>{formatDayLabel(date, today)}</span>
        <button type="button" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label={t("Next day")}>
          <ChevronRight size={20} strokeWidth={1.75} />
        </button>
        <button ref={menuButton} type="button" aria-haspopup="dialog" aria-expanded={menuOpen || calendarOpen}
          aria-label={t("Day menu")} onClick={() => setMenuOpen(true)}><Menu size={20} strokeWidth={1.75} /></button>
      </div>
      <DiaryWeekStrip date={date} today={today} timezone={timezone} currentDay={day}
        onSelect={(value) => { if (value <= today) setDate(value); }} />
      {menuOpen && <DiaryDayMenu collapsed={collapsed} hideTotals={hideTotals}
        onCollapse={() => setCollapsed((value) => !value)} onTotals={() => setHideTotals((value) => !value)}
        onCalendar={() => { setMenuOpen(false); setCalendarOpen(true); }}
        onClose={() => setMenuOpen(false)} returnFocus={menuButton.current} />}
      {calendarOpen && <DiaryCalendar date={date} today={today}
        onSelect={(value) => { if (value <= today) setDate(value); }}
        onClose={() => setCalendarOpen(false)} returnFocus={menuButton.current} />}

      {error ? (
        <p className="text-sm text-label-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}

      <section className="card">
        {!day ? (
          <p className="text-label-stone-600">{t("Loading…")}</p>
        ) : (
          <DayProgress
            totals={day.totals}
            targets={day.targets}
            remaining={day.remaining}
          />
        )}
        {day && day.meals.length > 0 ? (
          <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-tint-stone-50 px-3 py-2 text-sm text-label-stone-700 ring-1 ring-line-stone-200">
            <input
              type="checkbox"
              className="size-5 accent-amber-600"
              checked={day.incomplete}
              onChange={(e) => void toggleIncomplete(e.target.checked)}
            />
            <span>
              {t("I forgot to log something this day")}
              <span className="block text-xs text-label-stone-500">
                {t("We'll leave this day out when learning your energy needs.")}
              </span>
            </span>
          </label>
        ) : null}
      </section>

      {date === today ? <TextLogBox onLogged={acceptDay} /> : null}

      {day && mealGroups(day.meals, hiddenItems).map(({ meal, items, totals }) => (
        <section key={meal.id} className="card diary-meal">
          <h2>{t("{{meal}} · {{time}}", {
            meal: t(MEAL_TYPE_LABELS[meal.mealType]), time: mealTime(meal.loggedAt, day.timezone, locale()),
          })}</h2>
          {!collapsed && <>
            {!hideTotals && <p className="diary-subtotal">{t("{{kcal}} kcal · {{protein}}P · {{fat}}F · {{carbs}}C", {
              kcal: Math.round(totals.energyKcal), protein: Math.round(totals.proteinG),
              fat: Math.round(totals.fatG), carbs: Math.round(totals.carbsG),
            })}</p>}
            <ul>{items.map((item) => <ItemRow key={item.id} item={item}
              onRemove={() => removeItem(meal, item)} onChangeQuantity={(quantity) => changeQuantity(meal, item, quantity)} />)}</ul>
          </>}
        </section>
      ))}
      {day && mealGroups(day.meals, hiddenItems).length === 0 && <p className="card text-muted">{t("Nothing yet.")}</p>}

      <Link
        to="/foods"
        className="flex min-h-12 items-center justify-center rounded-2xl bg-indicator-amber-600 px-4 py-3 font-semibold text-primary-foreground transition hover:bg-indicator-amber-700"
      >
        {t("+ Add food")}
      </Link>
      <Link
        to="/recipes"
        className="flex min-h-12 items-center justify-center rounded-2xl border border-control-border bg-surface px-4 py-3 font-semibold text-label-stone-800"
      >
        {t("My recipes")}
      </Link>
    </>
  );
}

function ItemRow({
  item,
  onRemove,
  onChangeQuantity,
}: {
  item: MealItem;
  onRemove: () => void;
  onChangeQuantity: (quantity: number) => Promise<void>;
}) {
  useLocale();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(String(item.quantity));
  const [saving, setSaving] = useState(false);
  const value = Number(text);

  async function save() {
    if (!(value > 0)) return;
    setSaving(true);
    await onChangeQuantity(value);
    setSaving(false);
    setEditing(false);
  }

  return (
    <li className="diary-food-row">
      <div className="flex items-center justify-between gap-2">
        {item.isQuickAdd ? (
          <Zap
            size={28}
            className="shrink-0 text-mango-deep"
            aria-hidden="true"
          />
        ) : (
          <FoodIcon food={item} size={32} />
        )}
        <button type="button" className="diary-food-edit" aria-label={t("Edit {{name}}", { name: foodName(item) })}
          onClick={() => { setText(String(item.quantity)); setEditing((value) => !value); }}>
          <span className="diary-food-name font-medium text-ink">
            {item.isQuickAdd ? t("Quick add") : foodName(item)}
          </span>
          {item.isQuickAdd && item.name !== "Quick add" && (
            <span className="diary-food-name text-sm text-muted">{item.name}</span>
          )}
          <span className="diary-food-nutrition">{t("{{kcal}} kcal · {{protein}}P · {{fat}}F · {{carbs}}C · {{grams}} g", {
            kcal: item.nutrition.energyKcal, protein: item.nutrition.proteinG, fat: item.nutrition.fatG,
            carbs: item.nutrition.carbsG, grams: item.nutrition.grams,
          })}</span>
          <span className="block text-xs text-muted">{item.quantity} {unitLabel(item.unitName)}</span>
        </button>
        <div className="diary-food-actions">
          <button
            type="button"
            onClick={() => {
              setText(String(item.quantity));
              setEditing((v) => !v);
            }}
            className="min-h-10 rounded-xl px-3 text-sm font-semibold text-label-amber-800 hover:bg-tint-amber-50"
          >
            {t("Edit")}
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={t("Remove {{value1}}", { value1: foodName(item) })}
            className="min-h-10 rounded-xl px-3 text-sm font-semibold text-label-rose-700 hover:bg-tint-rose-50"
          >
            {t("Remove")}
          </button>
        </div>
      </div>
      {editing ? (
        <div className="mt-2 flex gap-2">
          <input
            aria-label={t("New quantity of {{value1}}", {
              value1: foodName(item),
            })}
            className="min-h-10 w-24 rounded-xl border border-control-border bg-control px-3 text-center"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.5"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <span className="self-center text-sm text-label-stone-600">
            {unitLabel(item.unitName)}
          </span>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !(value > 0)}
            className="ml-auto min-h-10 rounded-xl bg-indicator-amber-600 px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {saving ? t("Saving…") : t("Save")}
          </button>
        </div>
      ) : null}
    </li>
  );
}

function RecentView({ today }: { today: string }) {
  useLocale();
  const timezone = useTimezone();
  const [meals, setMeals] = useState<MealLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    api
      .listMeals(addDays(today, -13), today)
      .then((res) => setMeals(res.meals))
      .catch((err: unknown) =>
        setError(errorText(err, t("Could not load recent meals"))),
      );
  }, [today]);

  async function logAgain(meal: MealLog) {
    setBusyId(meal.id);
    try {
      const res = await api.logMealAgain({
        sourceMealLogId: meal.id,
        mealType: currentMealType(timezone),
      });
      if (res.meal) setMeals((prev) => (prev ? [res.meal!, ...prev] : prev));
      announceRewards(
        res.rewards,
        t("{{value1}} Logged {{value2}} again.", {
          value1: cheer(),
          value2: meal.items.map((i) => i.name).join(", "),
        }),
      );
    } catch (err) {
      setError(errorText(err, t("Could not log that again")));
    } finally {
      setBusyId(null);
    }
  }

  if (error) {
    return (
      <p className="text-sm text-label-red-700" role="alert">
        {errorMessage(error)}
      </p>
    );
  }
  if (!meals) return <p className="text-label-stone-600">{t("Loading…")}</p>;
  if (meals.length === 0) {
    return (
      <p className="rounded-3xl bg-surface/80 p-6 text-label-stone-600 ring-1 ring-line-amber-100">
        {t(
          "Meals you log will show here so you can log them again in one tap.",
        )}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {meals.map((meal) => (
        <li
          key={meal.id}
          className="rounded-2xl bg-surface px-4 py-3 ring-1 ring-line-stone-200"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-wide text-label-amber-700 uppercase">
                {formatDayLabel(meal.localDate, today)} ·{" "}
                {t(MEAL_TYPE_LABELS[meal.mealType])}
              </p>
              <p className="truncate font-medium text-label-stone-900">
                {meal.items
                  .map(
                    (i) => `${i.quantity} ${unitLabel(i.unitName)} ${i.name}`,
                  )
                  .join(", ")}
              </p>
              <p className="text-sm text-label-stone-500">
                {meal.totals.energyKcal} {t(" kcal")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void logAgain(meal)}
              disabled={busyId === meal.id}
              className="min-h-11 shrink-0 rounded-2xl bg-indicator-amber-600 px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busyId === meal.id ? "…" : t("Log again")}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
