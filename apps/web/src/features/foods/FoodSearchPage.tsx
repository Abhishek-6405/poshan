import { errorMessage } from "../../i18n/index.ts";
import { foodName } from "../../i18n/index.ts";
import { locale, t, useLocale } from "../../i18n/index.ts";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Camera, Check, ChevronDown, ChevronUp, Plus, ScanBarcode, Search, Sparkles, Star, Zap } from "lucide-react";
import {
  BarcodeSchema,
  MEAL_TYPES,
  calculatePortionNutrition,
  normalizeSearchText,
  type CreateMealRequest,
  type DaySummary,
  type FoodHistory,
  type FoodDetail,
  type FoodSummary,
  type MealType,
  type RecipeSummary,
} from "@poshan/shared";
import { useDebouncedValue } from "../../hooks/useDebouncedValue.ts";
import { api } from "../../lib/api.ts";
import { unitLabel } from "../../lib/labels.ts";
import { cheer } from "../../lib/toast.ts";
import { announceRewards } from "../../lib/rewards.ts";
import { BarcodeScanner } from "./BarcodeScanner.tsx";
import { FoodDetailSheet, type AddToLogInput } from "./FoodDetailSheet.tsx";
import {
  DietMismatchBadge,
  OpenFoodFactsCredit,
  FoodDataBadge,
} from "./FoodBits.tsx";
import { defaultPortionKcal, defaultQuantityFor } from "./portion.ts";
import { RecipeLogSheet } from "./RecipeLogSheet.tsx";
import { FoodIcon } from "../../components/FoodIcon.tsx";
import { QuickAddForm } from "./FoodEntryForms.tsx";
import { MealWriteError, MealWriteFeedback, mealWriteStale, useMealWrite, useMealWriteReceipt, useMealWriteScope, useMealWriteStatus } from "../../lib/meal-write.ts";
import { createDaySummaryGate, dateRoute, dateText, loggingDate, validLoggingDate } from "../today/diary.ts";
import { TextLogBox } from "../today/TextLogBox.tsx";
import { LOGGER_TABS, loggerTabFromParam, type LoggerTab } from "./logger-tabs.ts";
import {
  filterLibrary,
  mergeLibrary,
  sortLibrary,
  type LibraryEntryType,
} from "./library.ts";
import {
  parseBudgetInput,
  suggestForBudget,
  type SuggestMode,
} from "./budget-suggest.ts";
import {
  groupResults,
  highlightSegments,
  nutritionLine,
  selectionTotalKcal,
  toggleSelection,
  type SearchGroupKey,
  type SelectionEntry,
} from "./search-groups.ts";
import {
  currentMealType,
  MEAL_TYPE_LABELS,
  todayIn,
  useTimezone,
} from "../../lib/day.ts";

const SEARCH_DELAY_MS = 300;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function FoodSearchPage() {
  useLocale();
  const mealWrite = useMealWrite();
  const capture = useMealWriteScope();
  const receipt = useMealWriteReceipt();
  const adoptedReceipt = useRef(receipt?.summary ? receipt.id : undefined);
  const writeBlocked = useMealWriteStatus() !== null;
  const [params, setParams] = useSearchParams();
  const { key: routeKey } = useLocation();
  const loggingDay = loggingDate(params);
  const navigate = useNavigate();
  const tab = loggerTabFromParam(params.get("tab"));
  const [selected, setSelected] = useState<FoodDetail | null>(null);
  const timezone = useTimezone();
  const [mealType, setMealType] = useState<MealType>(() =>
    currentMealType(timezone),
  );
  const [history, setHistory] = useState<FoodHistory | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  const today = todayIn(timezone);
  const targetDay = loggingDay ?? today;
  const validDay = validLoggingDate(loggingDay, today);
  const diaryRoute = dateRoute("/today", loggingDay);
  const [loadedSummary, setDaySummary] = useState<DaySummary | null>(null);
  const daySummary = loadedSummary?.date === targetDay && loadedSummary.timezone === timezone ? loadedSummary : null;
  const dateKey = `${timezone}|${targetDay}`;
  const [summaries] = useState(createDaySummaryGate);
  summaries.select(dateKey);

  const refreshTotals = useCallback(() => {
    if (!validDay) return;
    const current = capture();
    const isCurrent = summaries.startRead(dateKey);
    void api.getDay(targetDay).then((day) => {
      if (current() && isCurrent() && day.date === targetDay && day.timezone === timezone) setDaySummary(day);
    }).catch(() => {});
  }, [capture, dateKey, summaries, targetDay, timezone, validDay]);
  useEffect(() => {
    refreshTotals();
    return summaries.cancelReads;
  }, [refreshTotals, routeKey, summaries]);

  useEffect(() => {
    if (!receipt?.summary || adoptedReceipt.current === receipt.id) return;
    adoptedReceipt.current = receipt.id;
    const summary = receipt?.summary;
    if (summary?.date === targetDay && summary.timezone === timezone) {
      summaries.cancelReads();
      setDaySummary(summary);
    }
  }, [receipt, summaries, targetDay, timezone]);

  async function writeMeal(body: CreateMealRequest, current?: () => boolean) {
    const screen = capture();
    let complete: ReturnType<typeof summaries.startWrite>;
    const result = await mealWrite(body, loggingDay, timezone, (request, keyed) => api.createMeal(request, keyed), {
      onSend: () => { complete = summaries.startWrite(dateKey); },
    }).catch((error: unknown) => {
      if (error instanceof MealWriteError && error.kind === "ambiguous") refreshTotals();
      throw error;
    });
    if (!screen()) throw new MealWriteError("stale");
    const action = complete!();
    if (action !== "ignore") {
      // A late older write still changed the day, so read fresh totals instead of adopting its snapshot.
      if (action === "refresh" || result.day.date !== targetDay || result.day.timezone !== timezone) {
        refreshTotals();
      } else {
        setDaySummary(result.day);
      }
    }
    if (current?.() === false || result.idempotencyStatus === "replayed") throw new MealWriteError("stale");
    return result;
  }
  async function reloadHistory() {
    const current = capture();
    const history = await api.foodHistory();
    if (current()) setHistory(history);
  }
  useEffect(() => {
    void reloadHistory().catch(() => {});
  }, [routeKey]);
  function afterLogged() {
    if (!summaries.isSelected(dateKey)) return;
    setNotice(t("Meal logged!"));
    void reloadHistory().catch(() => {});
  }
  async function addDefault(
    food: FoodSummary,
    portion?: { quantity: number; unitName: string },
  ) {
    if (adding || !food.defaultUnit) return;
    const current = capture();
    setAdding(true);
    setDetailError(null);
    try {
      const result = await writeMeal({
        mealType,
        items: [
          {
            foodId: food.id,
            quantity: portion?.quantity ?? defaultQuantityFor(food.defaultUnit),
            unitName: portion?.unitName ?? food.defaultUnit.name,
          },
        ],
      });
      if (!current()) return;
      announceRewards(result.rewards, cheer());
      afterLogged();
    } catch (error) {
      if (!mealWriteStale(error)) setDetailError(errorText(error, t("Could not log this meal.")));
    } finally {
      setAdding(false);
    }
  }
  const [detailError, setDetailError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<FoodSummary[] | null>(null);
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  const [results, setResults] = useState<FoodSummary[]>([]);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<RecipeSummary | null>(
    null,
  );
  const [selection, setSelection] = useState<Map<string, SelectionEntry>>(
    () => new Map(),
  );
  const [selectNotice, setSelectNotice] = useState("");
  const [loggingSelection, setLoggingSelection] = useState(false);
  const historyIds = new Set(
    [...(history?.recent ?? []), ...(history?.picks ?? [])].map(
      (entry) => entry.food.id,
    ),
  );

  function toggleSelect(food: FoodSummary) {
    if (!food.defaultUnit) return;
    const quantity = defaultQuantityFor(food.defaultUnit);
    const line = nutritionLine(food.nutrientsPer100g, food.defaultUnit, quantity);
    const { selection: next, capped } = toggleSelection(selection, {
      foodId: food.id,
      quantity,
      unitName: food.defaultUnit.name,
      kcal: line?.kcal ?? null,
    });
    setSelection(next);
    setSelectNotice(capped ? t("You can log up to 30 foods at once.") : "");
  }

  async function logSelection() {
    if (loggingSelection || selection.size === 0) return;
    const current = capture();
    setLoggingSelection(true);
    setSelectNotice("");
    try {
      const res = await writeMeal({
        mealType,
        items: [...selection.values()].map((entry) => ({
          foodId: entry.foodId,
          quantity: entry.quantity,
          unitName: entry.unitName,
        })),
      });
      if (!current()) return;
      setSelection(new Map());
      announceRewards(res.rewards, cheer());
      afterLogged();
    } catch (error) {
      if (!mealWriteStale(error)) setSelectNotice(errorText(error, t("Could not log this meal.")));
    } finally {
      setLoggingSelection(false);
    }
  }

  async function addFoodToLog({
    food,
    quantity,
    unitName,
    mealType,
  }: AddToLogInput, current: () => boolean) {
    const res = await writeMeal({
      mealType,
      items: [{ foodId: food.id, quantity, unitName }],
    }, current);
    if (!current()) return;
    setSelected(null);
    announceRewards(res.rewards, cheer());
    afterLogged();
  }

  async function logRecipe(body: CreateMealRequest, current: () => boolean) {
    const result = await writeMeal(body, current);
    if (!current()) return;
    setSelectedRecipe(null);
    announceRewards(result.rewards, cheer());
    afterLogged();
  }

  const loadFavorites = useCallback(async () => {
    try {
      setFavoritesError(null);
      setFavorites((await api.listFavorites()).items);
    } catch (err) {
      setFavoritesError(errorText(err, t("Could not load favorites")));
    }
  }, []);
  const [myFoods, setMyFoods] = useState<FoodDetail[] | null>(null);
  const [myFoodsError, setMyFoodsError] = useState<string | null>(null);
  const [libraryRecipes, setLibraryRecipes] = useState<RecipeSummary[] | null>(
    null,
  );
  const [recipesError, setRecipesError] = useState<string | null>(null);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const loadLibrary = useCallback(async () => {
    // Each list fails independently so the others still show.
    await Promise.all([
      loadFavorites(),
      api
        .myFoods()
        .then((res) => {
          setMyFoods(res.items);
          setMyFoodsError(null);
        })
        .catch((err: unknown) =>
          setMyFoodsError(errorText(err, t("Could not load your foods"))),
        ),
      api
        .listRecipes()
        .then((res) => {
          setLibraryRecipes(res.recipes);
          setRecipesError(null);
        })
        .catch((err: unknown) =>
          setRecipesError(errorText(err, t("Could not load your recipes"))),
        ),
    ]);
    setLibraryLoaded(true);
  }, [loadFavorites]);

  function openTab(next: LoggerTab) {
    const updated = new URLSearchParams(params);
    updated.set("tab", next);
    setParams(updated, { replace: true });
  }
  // Load the Library lists the first time the tab opens.
  useEffect(() => {
    if (tab === "library" && !libraryLoaded) void loadLibrary();
  }, [tab, libraryLoaded, loadLibrary]);
  function onTablistKey(event: KeyboardEvent<HTMLDivElement>) {
    const delta =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const index = LOGGER_TABS.indexOf(tab);
    const next =
      LOGGER_TABS[(index + delta + LOGGER_TABS.length) % LOGGER_TABS.length];
    openTab(next);
    document.getElementById(`logger-tab-${next}`)?.focus();
  }

  async function openFood(id: string) {
    setDetailError(null);
    try {
      setSelected((await api.getFood(id)).food);
    } catch (err) {
      setDetailError(errorText(err, t("Could not open this food")));
    }
  }

  async function toggleFavorite(food: FoodDetail) {
    try {
      if (food.isFavorite) {
        await api.removeFavorite(food.id);
      } else {
        await api.addFavorite(food.id);
      }
    } catch (err) {
      setDetailError(errorText(err, t("Could not update favorites")));
      return;
    }
    const isFavorite = !food.isFavorite;
    setSelected((prev) =>
      prev && prev.id === food.id ? { ...prev, isFavorite } : prev,
    );
    setResults((prev) =>
      prev.map((f) => (f.id === food.id ? { ...f, isFavorite } : f)),
    );
    if (favorites !== null) void loadFavorites();
  }

  if (!validDay) return (
    <main className="app-page">
      <p role="alert">{t("Choose a valid logging date.")}</p>
      <Link to={diaryRoute}>{t("Food Log")}</Link>
    </main>
  );

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col gap-4 px-4 py-8">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          to="/"
          aria-label={t("← Home")}
          className="icon-button shrink-0"
        >
          <ArrowLeft size={20} strokeWidth={1.75} />
        </Link>
        <h1 className="min-w-0 truncate text-2xl font-semibold tracking-tight text-label-stone-900">
          {t("Foods")}
        </h1>
        <button
          type="button"
          className="logger-totals"
          onClick={() => navigate(diaryRoute)}
          aria-label={targetDay === today
            ? t("Today's calories · open Food Log")
            : t("Calories for {{date}} · open Food Log", {
                date: dateText(targetDay, locale(), { day: "numeric", month: "long", year: "numeric" }),
              })}
        >
          {!daySummary
            ? "…"
            : daySummary.targets
              ? t("{{value1}} / {{value2}} kcal", {
                  value1: Math.round(daySummary.totals.energyKcal),
                  value2: daySummary.targets.caloriesKcal,
                })
              : `${Math.round(daySummary.totals.energyKcal)} ${t("kcal")}`}
        </button>
      </div>

      <MealWriteFeedback />
      {loggingDay !== null && (
        <p className="text-sm text-muted">{t("Logging for {{date}}", { date: dateText(loggingDay, locale(), { day: "numeric", month: "long", year: "numeric" }) })}</p>
      )}
      <div
        className="logger-tabs"
        role="tablist"
        aria-label={t("Log food")}
        onKeyDown={onTablistKey}
      >
        {(
          [
            ["scan", "Scan", ScanBarcode],
            ["search", "Search", Search],
            ["quick", "Quick add", Zap],
            ["library", "Library", Star],
            ["describe", "Describe", Sparkles],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            id={`logger-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => openTab(id)}
          >
            <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
            {t(label)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 font-semibold">
          {t("Meal")}
          <select
            aria-label={t("Meal")}
            className="min-h-11 rounded-lg border border-control-border bg-control px-3"
            value={mealType}
            onChange={(event) => setMealType(event.target.value as MealType)}
          >
            {MEAL_TYPES.map((meal) => (
              <option key={meal} value={meal}>
                {t(MEAL_TYPE_LABELS[meal])}
              </option>
            ))}
          </select>
        </label>
      </div>
      {notice && (
        <p aria-live="polite" className="text-sm text-protein">
          {notice}
        </p>
      )}
      {tab === "quick" && (
        <QuickAddForm mealType={mealType} createMeal={writeMeal} onLogged={afterLogged} />
      )}
      {tab === "describe" && (
        <>
          <TextLogBox loggingDay={loggingDay} createMeal={writeMeal} onLogged={afterLogged} />
          <Link
            to={dateRoute("/photo", loggingDay)}
            className="inline-flex min-h-11 items-center gap-2 self-start rounded-2xl border border-control-border bg-surface px-4 font-semibold text-label-stone-800"
          >
            <Camera size={18} strokeWidth={1.75} aria-hidden="true" />
            {t("Photo scan")}
          </Link>
        </>
      )}

      {detailError ? (
        <p className="text-sm text-label-red-700" role="alert">
          {errorMessage(detailError)}
        </p>
      ) : null}

      {tab === "search" ? (
        <SearchTab
          results={results}
          setResults={setResults}
          recipes={recipes}
          setRecipes={setRecipes}
          onOpen={openFood}
          onOpenRecipe={setSelectedRecipe}
          onQuickAdd={() => openTab("quick")}
          historyIds={historyIds}
          selection={selection}
          onToggleSelect={toggleSelect}
        >
          {history && history.recent.length > 0 && (
            <section aria-label={t("Recent")}>
              <h2 className="mb-2 font-semibold">{t("Recent")}</h2>
              <ul className="flex gap-3 overflow-x-auto pb-2">
                {history.recent.map((entry) => (
                  <li key={entry.food.id} className="w-24 shrink-0">
                    <button
                      disabled={adding || writeBlocked}
                      type="button"
                      aria-label={t("Add {{name}}", {
                        name: foodName(entry.food),
                      })}
                      className="flex min-h-24 w-full flex-col items-center gap-1 rounded-lg border border-control-border bg-control p-2"
                      onClick={() => void addDefault(entry.food, entry)}
                    >
                      <span className="relative">
                        <FoodIcon food={entry.food} />
                        <Plus
                          size={15}
                          className="absolute -right-2 bottom-0 rounded-full bg-mint-wash"
                        />
                      </span>
                      <span className="line-clamp-2 text-center text-xs font-semibold">
                        {foodName(entry.food)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {history && history.picks.length > 0 && (
            <section aria-label={t("Time picks")}>
              <h2 className="mb-2 font-semibold">
                {t("{{time}} Picks", {
                  time: new Intl.DateTimeFormat(undefined, {
                    timeZone: timezone,
                    hour: "numeric",
                    hour12: true,
                  }).format(new Date()),
                })}
              </h2>
              <FoodList
                foods={history.picks.map((entry) => entry.food)}
                onOpen={openFood}
                adding={adding || writeBlocked}
                onAdd={(food) =>
                  void addDefault(
                    food,
                    history.picks.find((entry) => entry.food.id === food.id),
                  )
                }
              />
            </section>
          )}
        </SearchTab>
      ) : null}

      {tab === "library" ? (
        <LibraryTab
          loggingDay={loggingDay}
          favorites={favorites}
          favoritesError={favoritesError}
          myFoods={myFoods}
          myFoodsError={myFoodsError}
          recipes={libraryRecipes}
          recipesError={recipesError}
          loaded={libraryLoaded}
          onOpen={openFood}
          onOpenRecipe={setSelectedRecipe}
          selection={selection}
          onToggleSelect={toggleSelect}
          daySummary={daySummary}
          onRefreshDay={refreshTotals}
          onSearchTab={() => openTab("search")}
        />
      ) : null}

      {tab === "scan" ? <ScanTab loggingDay={loggingDay} onFound={setSelected} /> : null}

      {selected ? (
        <FoodDetailSheet
          key={selected.id}
          food={selected}
          onClose={() => setSelected(null)}
          onToggleFavorite={toggleFavorite}
          onAddToLog={addFoodToLog}
        />
      ) : null}

      {selectedRecipe ? (
        <RecipeLogSheet
          key={selectedRecipe.id}
          recipe={selectedRecipe}
          onClose={() => setSelectedRecipe(null)}
          onLog={logRecipe}
        />
      ) : null}

      {(tab === "search" || tab === "library") && selectNotice && (
        <p role="status" className="text-sm text-label-stone-600">
          {selectNotice}
        </p>
      )}
      {(tab === "search" || tab === "library") && selection.size > 0 && (
        <>
          <div className="logger-pill-spacer" aria-hidden="true" />
          <div className="logger-pill">
            <button
              type="button"
              className="logger-pill-log"
              disabled={loggingSelection || writeBlocked}
              onClick={() => void logSelection()}
            >
              {loggingSelection
                ? t("Logging…")
                : t("Log Foods ({{value1}}) · {{value2}} kcal", {
                    value1: selection.size,
                    value2: selectionTotalKcal(selection),
                  })}
            </button>
            <button
              type="button"
              className="logger-pill-clear"
              disabled={loggingSelection}
              onClick={() => {
                setSelection(new Map());
                setSelectNotice("");
              }}
            >
              {t("Clear")}
            </button>
          </div>
        </>
      )}
    </main>
  );
}

function SearchTab({
  results,
  setResults,
  recipes,
  setRecipes,
  onOpen,
  onOpenRecipe,
  children,
  onQuickAdd,
  historyIds,
  selection,
  onToggleSelect,
}: {
  results: FoodSummary[];
  setResults: (items: FoodSummary[]) => void;
  recipes: RecipeSummary[];
  setRecipes: (items: RecipeSummary[]) => void;
  onOpen: (id: string) => void;
  onOpenRecipe: (recipe: RecipeSummary) => void;
  children: ReactNode;
  onQuickAdd: () => void;
  historyIds: ReadonlySet<string>;
  selection: ReadonlyMap<string, SelectionEntry>;
  onToggleSelect: (food: FoodSummary) => void;
}) {
  useLocale();
  const [query, setQuery] = useState("");
  const [completedQuery, setCompletedQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const requestId = useRef(0);

  useEffect(() => {
    if (!debounced) return;
    const id = ++requestId.current;
    let active = true;
    api
      .searchFoods(debounced)
      .then((res) => {
        if (!active || id !== requestId.current) return;
        setResults(res.items);
        setRecipes(res.recipes);
        setError(null);
        setCompletedQuery(debounced);
      })
      .catch((err: unknown) => {
        if (!active || id !== requestId.current) return;
        setResults([]);
        setRecipes([]);
        setError(errorText(err, t("Search failed")));
        setCompletedQuery(debounced);
      });
    return () => {
      active = false;
    };
  }, [debounced, setResults, setRecipes]);

  const term = query.trim();
  const searching =
    Boolean(term) && (completedQuery !== term || debounced !== term);
  const matches = (names: (string | null | undefined)[]) => {
    const tokens = normalizeSearchText(term).split(" ").filter(Boolean);
    const texts = names
      .filter((name): name is string => Boolean(name))
      .map(normalizeSearchText);
    return (
      tokens.length > 0 &&
      tokens.every((token) => texts.some((text) => text.includes(token)))
    );
  };
  const visible =
    term && !searching
      ? results.filter((food) =>
          matches([food.nameEn, food.nameHi, food.nameMr, ...food.aliases]),
        )
      : [];
  const visibleRecipes =
    term && !searching
      ? recipes.filter((recipe) => matches([recipe.name]))
      : [];

  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="sr-only">{t("Search foods")}</span>
        <input
          className="min-h-12 rounded-2xl border border-control-border bg-control px-4 py-3 text-lg text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
          type="search"
          placeholder={t("Try roti, dal, poha, paneer…")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </label>
      {!term && children}
      {error && term && !searching ? (
        <p className="text-sm text-label-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}
      {searching && visible.length === 0 && visibleRecipes.length === 0 ? (
        <p className="text-label-stone-600">{t("Searching…")}</p>
      ) : null}
      {!searching &&
      term &&
      visible.length === 0 &&
      visibleRecipes.length === 0 &&
      !error ? (
        <section aria-label={t("No foods found.")} className="space-y-3 py-4">
          <p className="text-label-stone-600">{t("No foods found.")}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-control-border px-3 font-semibold"
              onClick={onQuickAdd}
            >
              <Zap size={18} />
              {t("Quick add")}
            </button>
            <Link
              to="/my-foods"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-control-border px-3 font-semibold"
            >
              <Plus size={18} />
              {t("Create my food")}
            </Link>
          </div>
        </section>
      ) : null}
      {visibleRecipes.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {visibleRecipes.map((recipe) => (
            <li key={recipe.id}>
              <button
                type="button"
                onClick={() => onOpenRecipe(recipe)}
                className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-tint-emerald-50/60 px-4 py-3 text-left ring-1 ring-line-emerald-200 transition hover:ring-line-emerald-400"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-label-stone-900">
                      {recipe.name}
                    </span>
                    <span className="rounded-full bg-tint-emerald-100 px-2 py-0.5 text-xs font-semibold text-label-emerald-800">
                      {t("My recipe")}
                    </span>
                  </span>
                  <span className="block text-sm text-label-stone-500">
                    {t("1 serving")}
                  </span>
                </span>
                {
                  <span className="shrink-0 font-semibold text-label-stone-800">
                    {recipe.perServing.energyKcal} {t(" kcal")}
                  </span>
                }
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {visible.length > 0 ? (
        <>
          {groupResults(visible, historyIds).map((group) => (
            <section key={group.key} aria-label={groupLabel(group.key)}>
              <h2 className="mb-1 flex items-baseline gap-2 font-semibold">
                {groupLabel(group.key)}
                <span className="text-sm font-semibold text-label-stone-500">
                  {group.items.length}
                </span>
              </h2>
              <ul className="flex flex-col">
                {group.items.map((food) => (
                  <ResultRow
                    key={food.id}
                    food={food}
                    query={term}
                    selected={selection.has(food.id)}
                    onOpen={() => onOpen(food.id)}
                    onToggle={() => onToggleSelect(food)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : null}
    </>
  );
}

function groupLabel(key: SearchGroupKey): string {
  switch (key) {
    case "history":
      return t("From history");
    case "custom":
      return t("My foods");
    case "branded":
      return t("Branded");
    case "common":
      return t("Common");
  }
}

function Highlighted({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightSegments(text, query).map((segment, index) =>
        segment.matched ? (
          <mark key={index} className="logger-mark">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}

function ResultRow({
  food,
  query,
  selected,
  badge,
  onOpen,
  onToggle,
}: {
  food: FoodSummary;
  query: string;
  selected: boolean;
  badge?: string;
  onOpen: () => void;
  onToggle: () => void;
}) {
  useLocale();
  const unit = food.defaultUnit;
  const quantity = unit ? defaultQuantityFor(unit) : 1;
  const line = nutritionLine(food.nutrientsPer100g, unit, quantity);
  return (
    <li
      className={`logger-result-row${selected ? " logger-result-selected" : ""}`}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left"
      >
        <FoodIcon food={food} />
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-label-stone-900">
              <Highlighted text={foodName(food)} query={query} />
            </span>
            {badge ? <span className="logger-type-badge">{badge}</span> : null}
            {food.isFavorite ? (
              <span className="text-label-amber-500" aria-label={t("Favorite")}>
                <Star size={16} fill="currentColor" />
              </span>
            ) : null}
            <FoodDataBadge food={food} />
            {food.matchesDiet === false ? <DietMismatchBadge /> : null}
          </span>
          {line ? (
            <span className="block text-xs text-muted">
              {t("{{kcal}} kcal · {{protein}}P · {{fat}}F · {{carbs}}C · {{grams}} g", {
                kcal: line.kcal,
                protein: line.proteinG,
                fat: line.fatG,
                carbs: line.carbsG,
                grams: line.grams,
              })}
              {` · ${line.quantity} ${unitLabel(line.unitName)}`}
            </span>
          ) : (
            <span className="block text-xs text-muted">
              {t("No portion info")}
            </span>
          )}
          {food.source === "OPEN_FOOD_FACTS" ? (
            <OpenFoodFactsCredit barcode={food.barcode} />
          ) : null}
        </span>
      </button>
      <button
        type="button"
        className="logger-select-toggle"
        disabled={!unit || !line}
        aria-pressed={selected}
        aria-label={t("Select {{value1}}", { value1: foodName(food) })}
        onClick={onToggle}
      >
        {selected ? <Check size={18} strokeWidth={2.5} /> : <Plus size={18} />}
      </button>
    </li>
  );
}

function FoodList({
  foods,
  onOpen,
  onAdd,
  adding = false,
}: {
  foods: FoodSummary[];
  onOpen: (id: string) => void;
  onAdd?: (food: FoodSummary) => void;
  adding?: boolean;
}) {
  useLocale();
  return (
    <ul className="flex flex-col gap-2">
      {foods.map((food) => {
        const kcal = defaultPortionKcal(food);
        const unit = food.defaultUnit;
        const quantity = unit ? defaultQuantityFor(unit) : 1;
        const nutrition =
          food.nutrientsPer100g && unit
            ? calculatePortionNutrition(
                food.nutrientsPer100g,
                quantity,
                unit.gramsPerUnit,
              ).display
            : null;
        return (
          <li
            data-food-row={food.id}
            key={food.id}
            className="flex items-center gap-2 border-b border-border py-2"
          >
            <button
              type="button"
              onClick={() => onOpen(food.id)}
              className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left"
            >
              <FoodIcon food={food} />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-label-stone-900">
                    {foodName(food)}
                  </span>
                  {food.isFavorite ? (
                    <span className="text-label-amber-500" aria-label={t("Favorite")}>
                      <Star size={16} fill="currentColor" />
                    </span>
                  ) : null}
                  <FoodDataBadge food={food} />
                  {food.matchesDiet === false ? <DietMismatchBadge /> : null}
                </span>
                <span className="block text-sm text-label-stone-500">
                  {food.brand ? `${food.brand} · ` : ""}
                  {unit
                    ? `${quantity} ${unitLabel(unit.name)} (${Math.round(quantity * unit.gramsPerUnit)} ${t("g")})`
                    : t("No portion info")}
                </span>
                {nutrition && (
                  <span className="block text-xs text-muted">
                    {t(
                      "{{kcal}} kcal · P {{protein}} · F {{fat}} · C {{carbs}}",
                      {
                        kcal,
                        protein: nutrition.proteinG,
                        fat: nutrition.fatG,
                        carbs: nutrition.carbsG,
                      },
                    )}
                  </span>
                )}
                {food.source === "OPEN_FOOD_FACTS" ? (
                  <OpenFoodFactsCredit barcode={food.barcode} />
                ) : null}
              </span>
            </button>
            {onAdd && (
              <button
                type="button"
                disabled={adding || !nutrition}
                className="grid size-11 shrink-0 place-items-center rounded-full border border-control-border bg-mint-wash disabled:opacity-50"
                aria-label={t("Add {{name}}", { name: foodName(food) })}
                title={t("Add {{name}}", { name: foodName(food) })}
                onClick={() => onAdd(food)}
              >
                <Plus size={20} />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function libraryTypeLabel(type: LibraryEntryType): string {
  switch (type) {
    case "favorite":
      return t("Favorite");
    case "custom":
      return t("My food");
    case "recipe":
      return t("My recipe");
  }
}

function LibraryTab({
  loggingDay,
  favorites,
  favoritesError,
  myFoods,
  myFoodsError,
  recipes,
  recipesError,
  loaded,
  onOpen,
  onOpenRecipe,
  selection,
  onToggleSelect,
  daySummary,
  onRefreshDay,
  onSearchTab,
}: {
  loggingDay: string | null;
  favorites: FoodSummary[] | null;
  favoritesError: string | null;
  myFoods: FoodDetail[] | null;
  myFoodsError: string | null;
  recipes: RecipeSummary[] | null;
  recipesError: string | null;
  loaded: boolean;
  onOpen: (id: string) => void;
  onOpenRecipe: (recipe: RecipeSummary) => void;
  selection: ReadonlyMap<string, SelectionEntry>;
  onToggleSelect: (food: FoodSummary) => void;
  daySummary: DaySummary | null;
  onRefreshDay: () => void;
  onSearchTab: () => void;
}) {
  useLocale();
  const [query, setQuery] = useState("");
  const [fitOpen, setFitOpen] = useState(false);
  // Null until the section is first opened; then the user's text.
  const [budgetText, setBudgetText] = useState<string | null>(null);
  const [fitMode, setFitMode] = useState<SuggestMode>("fits");
  if (!loaded) return <p className="text-label-stone-600">{t("Loading…")}</p>;
  const entries = sortLibrary(
    mergeLibrary(favorites ?? [], myFoods ?? [], recipes ?? [], (food) =>
      foodName(food),
    ),
  );
  const visible = filterLibrary(entries, query);
  const remaining = daySummary?.targets
    ? Math.round(
        daySummary.targets.caloriesKcal - daySummary.totals.energyKcal,
      )
    : null;
  function openFit() {
    const next = !fitOpen;
    setFitOpen(next);
    if (!next) return;
    if (!daySummary) onRefreshDay();
    // Prefill once with today's remaining calories, when they are positive.
    if (budgetText === null)
      setBudgetText(remaining !== null && remaining > 0 ? String(remaining) : "");
  }
  const text = budgetText ?? "";
  const budget = parseBudgetInput(text);
  const suggestions =
    budget !== null
      ? suggestForBudget(entries, { kcalBudget: budget, mode: fitMode })
      : [];
  const renderEntry = (entry: (typeof entries)[number]) =>
    entry.food ? (
      <ResultRow
        key={entry.key}
        food={entry.food}
        query={query}
        badge={libraryTypeLabel(entry.type)}
        selected={selection.has(entry.food.id)}
        onOpen={() => onOpen(entry.food!.id)}
        onToggle={() => onToggleSelect(entry.food!)}
      />
    ) : entry.recipe ? (
      <li key={entry.key} className="logger-result-row">
        <button
          type="button"
          onClick={() => onOpenRecipe(entry.recipe!)}
          className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left"
        >
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-label-stone-900">
                <Highlighted text={entry.name} query={query} />
              </span>
              <span className="logger-type-badge">
                {libraryTypeLabel(entry.type)}
              </span>
            </span>
            <span className="block text-xs text-muted">
              {t("1 serving")}
              {` · ${Math.round(entry.recipe.perServing.energyKcal)} ${t("kcal")}`}
            </span>
          </span>
        </button>
      </li>
    ) : null;
  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="sr-only">{t("Search your library")}</span>
        <input
          className="min-h-12 rounded-2xl border border-control-border bg-control px-4 py-3 text-lg text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
          type="search"
          placeholder={t("Search your library")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <section className="rounded-3xl bg-surface/80 ring-1 ring-line-amber-100">
        <button
          type="button"
          className="budget-toggle"
          aria-expanded={fitOpen}
          onClick={openFit}
        >
          <span>{t("What fits my day?")}</span>
          {fitOpen ? (
            <ChevronUp size={18} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
        {fitOpen && (
          <div className="budget-body">
            <label className="flex flex-wrap items-center gap-2 text-sm font-semibold text-label-stone-700">
              {t("Calories to use")}
              <input
                className="min-h-11 w-28 rounded-xl border border-control-border bg-control px-3 text-center font-bold"
                type="text"
                inputMode="decimal"
                value={text}
                onChange={(event) => setBudgetText(event.target.value)}
              />
              <span className="text-label-stone-500">{t("kcal")}</span>
            </label>
            <div
              role="radiogroup"
              aria-label={t("What fits my day?")}
              className="budget-modes"
            >
              {(
                [
                  ["fits", "Fits my calories"],
                  ["protein", "Higher protein"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={fitMode === id}
                  onClick={() => setFitMode(id)}
                >
                  {fitMode === id && (
                    <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                  )}
                  {t(label)}
                </button>
              ))}
            </div>
            {text.trim() === "" ? (
              <p role="status" className="text-sm text-label-stone-600">
                {remaining !== null && remaining <= 0
                  ? t(
                      "You've reached today's target. You can still type an amount to see ideas.",
                    )
                  : t("Type an amount to see what fits.")}
              </p>
            ) : budget === null ? (
              <p role="status" className="text-sm text-label-stone-600">
                {t("Enter a valid amount above zero.")}
              </p>
            ) : suggestions.length === 0 ? (
              <p role="status" className="text-sm text-label-stone-600">
                {t("Nothing in your library fits that amount yet.")}{" "}
                <button
                  type="button"
                  className="font-semibold text-label-amber-800 underline"
                  onClick={onSearchTab}
                >
                  {t("Search")}
                </button>
              </p>
            ) : (
              <ul className="flex flex-col">{suggestions.map(renderEntry)}</ul>
            )}
          </div>
        )}
      </section>
      {[favoritesError, myFoodsError, recipesError]
        .filter((message): message is string => Boolean(message))
        .map((message) => (
          <p key={message} role="status" className="text-sm text-label-stone-600">
            {errorMessage(message)}
          </p>
        ))}
      {entries.length === 0 ? (
        <section className="space-y-3 rounded-3xl bg-surface/80 p-6 ring-1 ring-line-amber-100">
          <p className="text-label-stone-600">
            {t("Nothing saved yet. Star foods, create your own, or save a recipe.")}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/my-foods"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-control-border px-3 font-semibold"
            >
              <Plus size={18} />
              {t("Create my food")}
            </Link>
            <Link
              to={dateRoute("/recipes", loggingDay)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-control-border px-3 font-semibold"
            >
              {t("My recipes")}
            </Link>
          </div>
        </section>
      ) : visible.length === 0 ? (
        <p className="text-label-stone-600">{t("No matches in your library.")}</p>
      ) : (
        <ul className="flex flex-col">{visible.map(renderEntry)}</ul>
      )}
      <div className="flex flex-wrap gap-4">
        <Link
          to="/my-foods"
          className="min-h-11 py-2 font-semibold text-label-amber-800"
        >
          {t("My foods")}
        </Link>
        <Link
          to={dateRoute("/recipes", loggingDay)}
          className="min-h-11 py-2 font-semibold text-label-amber-800"
        >
          {t("My recipes")}
        </Link>
      </div>
    </>
  );
}

function ScanTab({ loggingDay, onFound }: { loggingDay: string | null; onFound: (food: FoodDetail) => void }) {
  useLocale();
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);

  async function lookup(raw: string) {
    const parsed = BarcodeSchema.safeParse(raw);
    if (!parsed.success) {
      setMessage(parsed.error.issues[0]?.message ?? t("Invalid barcode"));
      return;
    }
    setLooking(true);
    setMessage(null);
    try {
      const result = await api.lookupBarcode(parsed.data);
      if ("food" in result) {
        onFound(result.food);
      } else {
        setMessage(result.message);
      }
    } catch (err) {
      setMessage(errorText(err, t("Barcode lookup failed")));
    } finally {
      setLooking(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void lookup(code);
  }

  return (
    <div className="flex flex-col gap-4 rounded-3xl bg-surface/85 p-5 ring-1 ring-line-amber-100">
      <Link
        className="inline-flex min-h-11 items-center gap-2 font-semibold"
        to={dateRoute("/photo", loggingDay)}
      >
        <Camera size={20} />
        {t("SnapLog")}
      </Link>
      <BarcodeScanner
        onDetected={(detected) => {
          setCode(detected);
          void lookup(detected);
        }}
      />
      <form className="flex flex-col gap-2" onSubmit={onSubmit}>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-label-stone-700">
            {t("Or type the barcode")}
          </span>
          <input
            className="min-h-12 rounded-2xl border border-control-border bg-control px-4 py-3 text-lg tracking-wider text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
            inputMode="numeric"
            autoComplete="off"
            placeholder={t("e.g. 8901058851298")}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            maxLength={14}
          />
        </label>
        <button
          type="submit"
          disabled={looking || code.length === 0}
          className="min-h-12 rounded-2xl border border-control-border bg-control px-4 py-3 font-semibold text-label-stone-800 transition hover:bg-tint-stone-50 disabled:opacity-50"
        >
          {looking ? t("Looking up…") : t("Look up barcode")}
        </button>
      </form>
      {message ? (
        <p
          className="rounded-2xl bg-tint-amber-50 px-4 py-3 text-sm text-label-stone-700"
          role="status"
        >
          {t(message)}
        </p>
      ) : null}
      <p className="text-xs text-label-stone-500">
        {t(
          "Packaged foods are looked up in Open Food Facts, a free community database.",
        )}
      </p>
    </div>
  );
}
