import { FoodIcon } from "../../components/FoodIcon.tsx";
import { ChevronLeft, ChevronRight, Menu, Zap } from "lucide-react";
import { errorMessage, foodName } from "../../i18n/index.ts";
import { t, useLocale, locale } from "../../i18n/index.ts";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  addDays,
  localDateOf,
  type DaySummary,
  type MealItem,
  type MealLog,
  type Rewards,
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
import { DiaryCopySheet } from "./DiaryCopySheet.tsx";
import {
  copyTimestamp,
  dateRoute,
  dateText,
  hasIdenticalMeal,
  loggingDate,
  mealGroups,
  mealTime,
  validLoggingDate,
} from "./diary.ts";
import { copyMealOperations, MealWriteFeedback, mealWriteStale, mealWrites, useMealWrite, useMealWriteReceipt, useMealWriteScope, useMealWriteStatus } from "../../lib/meal-write.ts";
import { mealsToRecipeDraft } from "../recipes/recipe-draft.ts";

const UNDO_MS = 5000;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/** Where selected meals are copied. "now" keeps the server default timestamp. */
type CopyTarget = { kind: "now"; anchor?: { date: string; iso: string } } | { kind: "date"; date: string };
type CopyCheckpoint = {
  succeeded: number;
  failed: number;
  target: CopyTarget;
  remainingIds: string[];
  unresolvedId?: string;
};
let interruptedCopy: { session: number; sourceDate: string; checkpoint: CopyCheckpoint } | null = null;
mealWrites.subscribe(() => {
  if (interruptedCopy?.session !== mealWrites.generation()) interruptedCopy = null;
  const receipt = mealWrites.receipt();
  if (interruptedCopy && receipt && interruptedCopy.checkpoint.unresolvedId === receipt.id &&
      (receipt.phase === "confirmed" || mealWrites.get() === null)) {
    const checkpoint = interruptedCopy.checkpoint;
    interruptedCopy = { ...interruptedCopy, checkpoint: {
      ...checkpoint, unresolvedId: undefined,
      succeeded: checkpoint.succeeded + (receipt.phase === "confirmed" && receipt.notice !== "deleted" ? 1 : 0),
    } };
  }
});

export function TodayPage() {
  useLocale();
  const timezone = useTimezone();
  const today = todayIn(timezone);
  const [tab, setTab] = useState<"day" | "recent">("day");
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  useEffect(() => {
    if (location.state?.mealReview) setTab("day");
  }, [location.key, location.state]);
  const explicitDate = loggingDate(params);
  const date = explicitDate ?? today;
  const validDate = validLoggingDate(explicitDate, today);
  function setDate(day: string) {
    const next = new URLSearchParams(params);
    next.set("date", day);
    setParams(next, { replace: true });
  }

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
      {!validDate ? (
        <div>
          <p role="alert">{t("Choose a valid logging date.")}</p>
          <button type="button" onClick={() => setDate(today)}>{t("Today")}</button>
        </div>
      ) : tab === "day" ? (
        <DayView date={date} setDate={setDate} today={today} />
      ) : (
        <>
          {explicitDate !== null && (
            <p className="text-sm text-muted">{t("Logging for {{date}}", { date: dateText(explicitDate, locale(), { dateStyle: "long" }) })}</p>
          )}
          <MealWriteFeedback />
          <RecentView today={today} loggingDay={explicitDate} />
        </>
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
  const capture = useMealWriteScope(date + timezone);
  const location = useLocation();
  const writeStatus = useMealWriteStatus();
  const receipt = useMealWriteReceipt();
  const adoptedReceipt = useRef(receipt?.summary ? receipt.id : undefined);
  const confirmedId = receipt?.phase === "confirmed" && receipt.date === date ? receipt.id : null;
  const reviewId = writeStatus && writeStatus !== "pending" &&
    writeStatus.phase === "ambiguous" && writeStatus.date === date ? writeStatus.id : null;
  const [reviewed, setReviewed] = useState<string | null>(null);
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
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [copySheetOpen, setCopySheetOpen] = useState(false);
  const [copying, setCopying] = useState<{ done: number; total: number } | null>(null);
  const [copyFailure, setCopyFailure] = useState<CopyCheckpoint | null>(null);
  // Day summary for a copy target on another date; keeps the week strip fresh.
  const [stripDay, setStripDay] = useState<DaySummary | null>(null);
  const copyBusy = useRef(false);
  const navigate = useNavigate();
  const [recipeNotice, setRecipeNotice] = useState("");
  const savedCopy = interruptedCopy?.sourceDate === date ? interruptedCopy.checkpoint : null;

  useEffect(() => {
    setSelecting(!!savedCopy);
    setSelected(new Set(savedCopy?.remainingIds));
    setCopySheetOpen(false);
    setCopyFailure(savedCopy);
  }, [date, savedCopy]);
  useEffect(() => {
    setStripDay(null);
    setRecipeNotice("");
  }, [date]);

  useEffect(() => {
    let cancelled = false;
    const current = capture();
    const version = ++loadVersion.current;
    if (receipt?.summary && adoptedReceipt.current !== receipt.id) {
      adoptedReceipt.current = receipt.id;
      if (receipt.summary.date === date && receipt.summary.timezone === timezone) setDay(receipt.summary);
    }
    setError(null);
    void api.getDay(date).then((res) => {
      if (!cancelled && current() && version === loadVersion.current) {
        setDay(res);
        if (reviewId && res.date === date) setReviewed(reviewId);
      }
    }).catch((err: unknown) => {
      if (!cancelled && current() && version === loadVersion.current) setError(errorText(err, t("Could not load this day")));
    });
    return () => { cancelled = true; };
  }, [capture, date, timezone, reviewId, confirmedId, location.key]);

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

  const groups = day ? mealGroups(day.meals, hiddenItems) : [];

  function startSelection(all: boolean) {
    setCopyFailure(null);
    setSelected(all ? new Set(groups.map(({ meal }) => meal.id)) : new Set());
    setSelecting(true);
  }

  function toggleSelected(mealId: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(mealId)) next.delete(mealId);
      else next.add(mealId);
      return next;
    });
  }

  /** Opens the recipe builder prefilled from the selected meals' foods. */
  function saveAsRecipe() {
    if (!day || selected.size === 0) return;
    const byId = new Map(day.meals.map((meal) => [meal.id, meal]));
    const chosen = [...selected]
      .map((id) => byId.get(id))
      .filter((meal): meal is MealLog => Boolean(meal));
    const draft = mealsToRecipeDraft(
      chosen,
      (meal) =>
        `${t(MEAL_TYPE_LABELS[meal.mealType])} · ${dateText(meal.localDate, locale(), { day: "numeric", month: "short" })}`,
    );
    if (draft.ingredients.length === 0) {
      setRecipeNotice(
        t("These meals have no foods that can be saved as a recipe."),
      );
      return;
    }
    navigate(dateRoute("/recipes/new", date), { state: { recipeDraft: draft } });
  }

  async function runCopy(target: CopyTarget, mealIds: string[]) {
    if (!day || copyBusy.current || copying || mealIds.length === 0) return;
    const current = capture();
    const session = mealWrites.generation();
    let lease: ReturnType<typeof mealWrites.reserve> | undefined;
    copyBusy.current = true;
    try {
      lease = mealWrites.reserve();
      const now = new Date();
      const currentDay = localDateOf(now, timezone);
      const anchor = target.kind === "now"
        ? target.anchor ?? { date: currentDay, iso: now.toISOString() }
        : null;
      if (anchor) target = { kind: "now", anchor };
      const targetDate = target.kind === "date" ? target.date : anchor?.date ?? currentDay;
      if (targetDate > currentDay) {
        setError(t("Meals can be copied to today or earlier."));
        return;
      }
      const byId = new Map(day.meals.map((meal) => [meal.id, meal]));
      const chosen = mealIds.map((id) => byId.get(id)).filter((meal): meal is MealLog => Boolean(meal));
      if (chosen.length === 0) return;
      const pinnedNow = targetDate !== currentDay ? anchor?.iso : undefined;
      if (target.kind === "date") {
        try {
          const targetDay = await api.getDay(targetDate);
          if (!current()) return;
          const duplicate = chosen.some((meal) =>
            hasIdenticalMeal(meal, targetDay.meals, copyTimestamp(meal.loggedAt, targetDate, timezone)),
          );
          if (duplicate && !window.confirm(t("The target day already has an identical meal. Copy anyway?"))) return;
        } catch {
          // The duplicate check is best effort.
        }
      }
      if (!current()) return;
      setCopying({ done: 0, total: chosen.length });
      setCopyFailure(null);
      setError(null);
      let lastDay: DaySummary | null = null;
      let rewards: Rewards | undefined;
      const result = await copyMealOperations(chosen, async (meal) => {
        const res = await mealWrites.write({
          sourceMealLogId: meal.id,
          mealType: meal.mealType,
        }, null, timezone, (body, keyed) => api.logMealAgain(body, keyed), {
          lease, now, expectedDay: targetDate, kind: "LOG_AGAIN",
          copyTimestamp: target.kind === "date" ? copyTimestamp(meal.loggedAt, targetDate, timezone) : pinnedNow,
          label: meal.items.map((item) => item.name).join(", "),
        });
        lastDay = res.day;
        rewards = rewards ?? res.rewards;
        if (current()) setCopying((state) => state ? { ...state, done: state.done + 1 } : state);
      }, current);
      if (session !== mealWrites.generation()) return;
      const remainingIds = result.remaining.map((meal) => meal.id);
      const unresolved = mealWrites.get();
      const checkpoint = result.unresolved || remainingIds.length > 0 ? {
        succeeded: (copyFailure?.succeeded ?? 0) + result.succeeded.length,
        failed: remainingIds.length,
        target,
        remainingIds,
        unresolvedId: result.unresolved && unresolved && unresolved !== "pending" ? unresolved.id : undefined,
      } : null;
      interruptedCopy = checkpoint && { session, sourceDate: date, checkpoint };
      if (!current()) return;
      if (lastDay !== null) {
        const summary: DaySummary = lastDay;
        if (summary.date === selectedDate.current) acceptDay(summary);
        else setStripDay(summary);
      }
      setSelected(new Set(remainingIds));
      if (checkpoint) {
        setCopyFailure(checkpoint);
      } else {
        setSelecting(false);
      }
      if (result.succeeded.length > 0) {
        const targetLabel = formatDayLabel(targetDate, today);
        announceRewards(rewards, result.succeeded.length === 1
          ? t("Copied 1 meal to {{value1}}.", { value1: targetLabel })
          : t("Copied {{value1}} meals to {{value2}}.", { value1: result.succeeded.length, value2: targetLabel }));
      }
    } catch (error) {
      if (current() && !mealWriteStale(error)) setError(errorText(error, t("Could not log this meal.")));
    } finally {
      if (lease) mealWrites.release(lease);
      copyBusy.current = false;
      setCopying(null);
    }
  }

  return (
    <>
      <MealWriteFeedback reviewedDay={reviewId && reviewed === reviewId ? date : undefined} />
      {interruptedCopy && interruptedCopy.sourceDate !== date &&
        interruptedCopy.checkpoint.remainingIds.length > 0 && (
          <Link to={dateRoute("/today", interruptedCopy.sourceDate)} className="min-h-11 font-semibold">
            {t("Return to the remaining meal copies")}
          </Link>
        )}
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
      <DiaryWeekStrip date={date} today={today} timezone={timezone} currentDay={stripDay ?? day}
        onSelect={(value) => { if (value <= today) setDate(value); }} />
      {menuOpen && <DiaryDayMenu collapsed={collapsed} hideTotals={hideTotals}
        onCollapse={() => setCollapsed((value) => !value)} onTotals={() => setHideTotals((value) => !value)}
        onCalendar={() => { setMenuOpen(false); setCalendarOpen(true); }}
        onSelectMeals={() => startSelection(false)} onCopyDay={() => startSelection(true)}
        onClose={() => setMenuOpen(false)} returnFocus={menuButton.current} />}
      {calendarOpen && <DiaryCalendar date={date} today={today}
        onSelect={(value) => { if (value <= today) setDate(value); }}
        onClose={() => setCalendarOpen(false)} returnFocus={menuButton.current} />}
      {copySheetOpen && <DiaryCopySheet date={date} today={today}
        onPick={(value) => void runCopy({ kind: "date", date: value }, [...selected])}
        onClose={() => setCopySheetOpen(false)} returnFocus={menuButton.current} />}

      {selecting && (
        <div className="diary-select-bar">
          <span role="status">{t("{{value1}} selected", { value1: selected.size })}</span>
          <button type="button" disabled={copying !== null}
            onClick={() => setSelected(new Set(groups.map(({ meal }) => meal.id)))}>
            {t("Select all")}
          </button>
          <button type="button" disabled={copying !== null}
            onClick={() => {
              if (interruptedCopy?.sourceDate === date) interruptedCopy = null;
              setSelecting(false);
              setSelected(new Set());
              setCopyFailure(null);
            }}>
            {t("Cancel")}
          </button>
        </div>
      )}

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

      {date === today && !selecting ? <TextLogBox loggingDay={date} onLogged={acceptDay} /> : null}

      {day && groups.map(({ meal, items, totals }) => (
        <section key={meal.id} className="card diary-meal">
          <div className="diary-meal-head">
            {selecting && (
              <input type="checkbox" className="diary-meal-check"
                checked={selected.has(meal.id)} disabled={copying !== null}
                onChange={() => toggleSelected(meal.id)}
                aria-label={t("Select {{value1}}", {
                  value1: t("{{meal}} · {{time}}", {
                    meal: t(MEAL_TYPE_LABELS[meal.mealType]),
                    time: mealTime(meal.loggedAt, day.timezone, locale()),
                  }),
                })} />
            )}
            <h2>{t("{{meal}} · {{time}}", {
              meal: t(MEAL_TYPE_LABELS[meal.mealType]), time: mealTime(meal.loggedAt, day.timezone, locale()),
            })}</h2>
          </div>
          {!collapsed && <>
            {!hideTotals && <p className="diary-subtotal">{t("{{kcal}} kcal · {{protein}}P · {{fat}}F · {{carbs}}C", {
              kcal: Math.round(totals.energyKcal), protein: Math.round(totals.proteinG),
              fat: Math.round(totals.fatG), carbs: Math.round(totals.carbsG),
            })}</p>}
            <ul>{items.map((item) => <ItemRow key={item.id} item={item} readOnly={selecting}
              onRemove={() => removeItem(meal, item)} onChangeQuantity={(quantity) => changeQuantity(meal, item, quantity)} />)}</ul>
          </>}
        </section>
      ))}
      {day && groups.length === 0 && <p className="card text-muted">{t("Nothing yet.")}</p>}

      {!selecting && <Link
        to={dateRoute("/foods", date)}
        className="flex min-h-12 items-center justify-center rounded-2xl bg-indicator-amber-600 px-4 py-3 font-semibold text-primary-foreground transition hover:bg-indicator-amber-700"
      >
        {t("+ Add food")}
      </Link>}
      {!selecting && <Link
        to={dateRoute("/recipes", date)}
        className="flex min-h-12 items-center justify-center rounded-2xl border border-control-border bg-surface px-4 py-3 font-semibold text-label-stone-800"
      >
        {t("My recipes")}
      </Link>}

      {selecting && <div className="diary-copy-spacer" aria-hidden="true" />}
      {selecting && (
        <div className="diary-copy-bar">
          {copying ? (
            <p role="status" className="diary-copy-note">
              {t("Copying {{value1}} of {{value2}}…", {
                value1: Math.min(copying.done + 1, copying.total),
                value2: copying.total,
              })}
            </p>
          ) : copyFailure ? (
            <div className="diary-copy-actions">
              <p className="diary-copy-note">{t("Logging for {{date}}", {
                date: dateText(
                  copyFailure.target.kind === "date" ? copyFailure.target.date : copyFailure.target.anchor?.date ?? today,
                  locale(), { dateStyle: "long" },
                ),
              })}</p>
              <p role="alert" className="diary-copy-note">
                {t("{{value1}} copied, {{value2}} not copied yet.", {
                  value1: copyFailure.succeeded, value2: copyFailure.failed,
                })}
              </p>
              {copyFailure.unresolvedId && <p className="diary-copy-note">{t("One copy is unresolved. Review it before continuing.")}</p>}
              {copyFailure.remainingIds.length > 0 && (
                <button type="button" disabled={writeStatus !== null}
                  onClick={() => void runCopy(copyFailure.target, copyFailure.remainingIds)}>
                  {t("Retry")}
                </button>
              )}
            </div>
          ) : (
            <>
              <p className="diary-copy-note">{t("Only whole meals are copied.")}</p>
              <p className="diary-copy-note">
                {t("Meals copied to earlier days don't earn XP or streak.")}
              </p>
              {recipeNotice && (
                <p role="status" className="diary-copy-note">
                  {recipeNotice}
                </p>
              )}
              <div className="diary-copy-actions">
                <button type="button" disabled={selected.size === 0}
                  onClick={() => void runCopy({ kind: "now" }, [...selected])}>
                  {t("To now")}
                </button>
                <button type="button" disabled={selected.size === 0}
                  onClick={() => void runCopy({ kind: "date", date: today }, [...selected])}>
                  {t("To today")}
                </button>
                <button type="button" disabled={selected.size === 0}
                  onClick={() => setCopySheetOpen(true)}>
                  {t("Pick date")}
                </button>
                <button type="button" disabled={selected.size === 0}
                  onClick={saveAsRecipe}>
                  {t("Save as recipe")}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

function ItemRow({
  item,
  readOnly = false,
  onRemove,
  onChangeQuantity,
}: {
  item: MealItem;
  readOnly?: boolean;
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
        <button type="button" className="diary-food-edit" disabled={readOnly}
          aria-label={t("Edit {{name}}", { name: foodName(item) })}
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
        {!readOnly && (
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
        )}
      </div>
      {editing && !readOnly ? (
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

function RecentView({ today, loggingDay }: { today: string; loggingDay: string | null }) {
  useLocale();
  const timezone = useTimezone();
  const [meals, setMeals] = useState<MealLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mealWrite = useMealWrite();
  const capture = useMealWriteScope(loggingDay ?? undefined);
  const writeBlocked = useMealWriteStatus() !== null;
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const current = capture();
    api
      .listMeals(addDays(today, -13), today)
      .then((res) => { if (current()) setMeals(res.meals); })
      .catch((err: unknown) => {
        if (current()) setError(errorText(err, t("Could not load recent meals")));
      });
  }, [capture, today]);

  async function logAgain(meal: MealLog) {
    const current = capture();
    setBusyId(meal.id);
    setError(null);
    try {
      const res = await mealWrite({
        sourceMealLogId: meal.id,
        mealType: currentMealType(timezone),
      }, loggingDay, timezone, (body, keyed) => api.logMealAgain(body, keyed), { current, kind: "LOG_AGAIN" });
      if (!current() || res.idempotencyStatus === "replayed") return;
      if (res.meal) setMeals((prev) => (prev ? [res.meal!, ...prev] : prev));
      announceRewards(
        res.rewards,
        t("{{value1}} Logged {{value2}} again.", {
          value1: cheer(),
          value2: meal.items.map((i) => i.name).join(", "),
        }),
      );
    } catch (err) {
      if (!mealWriteStale(err)) setError(errorText(err, t("Could not log that again")));
    } finally {
      setBusyId(null);
    }
  }

  if (!meals && error) return <p role="alert">{errorMessage(error)}</p>;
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
      {error && <li role="alert">{errorMessage(error)}</li>}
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
              disabled={writeBlocked || busyId !== null}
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
