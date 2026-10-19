import { errorMessage } from "../../i18n/index.ts";
import { foodName } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Star } from "lucide-react";
import {
  BarcodeSchema,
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

type Tab = "search" | "favorites" | "scan";

const SEARCH_DELAY_MS = 300;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export function FoodSearchPage() {
  useLocale();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() =>
    params.get("tab") === "scan" ? "scan" : "search",
  );
  const [selected, setSelected] = useState<FoodDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<FoodSummary[] | null>(null);
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  const [results, setResults] = useState<FoodSummary[]>([]);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<RecipeSummary | null>(
    null,
  );

  async function addFoodToLog({
    food,
    quantity,
    unitName,
    mealType,
  }: AddToLogInput) {
    const res = await api.createMeal({
      mealType,
      items: [{ foodId: food.id, quantity, unitName }],
    });
    setSelected(null);
    announceRewards(res.rewards, cheer());
  }

  async function logRecipe(input: {
    recipeId: string;
    servings: number;
    mealType: MealType;
  }) {
    const res = await api.createMeal({
      mealType: input.mealType,
      items: [{ recipeId: input.recipeId, servings: input.servings }],
    });
    setSelectedRecipe(null);
    announceRewards(res.rewards, cheer());
  }

  const loadFavorites = useCallback(async () => {
    try {
      setFavoritesError(null);
      setFavorites((await api.listFavorites()).items);
    } catch (err) {
      setFavoritesError(errorText(err, t("Could not load favorites")));
    }
  }, []);

  function openTab(next: Tab) {
    setTab(next);
    if (next === "favorites") void loadFavorites();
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

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col gap-4 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight text-stone-900">
          {t("Foods")}
        </h1>
        <Link
          to="/"
          className="min-h-11 rounded-2xl px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50"
        >
          {t("← Home")}
        </Link>
      </div>

      <div
        className="grid grid-cols-3 gap-1 rounded-2xl bg-white/70 p-1 ring-1 ring-amber-100"
        role="tablist"
      >
        {(
          [
            ["search", "Search"],
            ["favorites", "Favorites"],
            ["scan", "Scan"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => openTab(id)}
            className={`min-h-11 rounded-xl text-sm font-semibold transition ${
              tab === id
                ? "bg-amber-500 text-white"
                : "text-stone-700 hover:bg-amber-50"
            }`}
          >
            {t(label)}
          </button>
        ))}
      </div>

      {detailError ? (
        <p className="text-sm text-red-700" role="alert">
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
        />
      ) : null}

      {tab === "favorites" ? (
        favoritesError ? (
          <p className="text-sm text-red-700" role="alert">
            {favoritesError}
          </p>
        ) : favorites === null ? (
          <p className="text-stone-600">{t("Loading favorites…")}</p>
        ) : favorites.length === 0 ? (
          <p className="rounded-3xl bg-white/80 p-6 text-stone-600 ring-1 ring-amber-100">
            {t("No favorites yet. Star any food to save it here.")}
          </p>
        ) : (
          <FoodList foods={favorites} onOpen={openFood} />
        )
      ) : null}

      {tab === "scan" ? <ScanTab onFound={setSelected} /> : null}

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
}: {
  results: FoodSummary[];
  setResults: (items: FoodSummary[]) => void;
  recipes: RecipeSummary[];
  setRecipes: (items: RecipeSummary[]) => void;
  onOpen: (id: string) => void;
  onOpenRecipe: (recipe: RecipeSummary) => void;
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
    api
      .searchFoods(debounced)
      .then((res) => {
        if (id !== requestId.current) return;
        setResults(res.items);
        setRecipes(res.recipes);
        setError(null);
        setCompletedQuery(debounced);
      })
      .catch((err: unknown) => {
        if (id !== requestId.current) return;
        setError(errorText(err, t("Search failed")));
        setCompletedQuery(debounced);
      });
  }, [debounced, setResults, setRecipes]);

  const searching = Boolean(debounced) && completedQuery !== debounced;
  const visible = debounced ? results : [];
  const visibleRecipes = debounced ? recipes : [];

  return (
    <>
      <label className="flex flex-col gap-1.5">
        <span className="sr-only">{t("Search foods")}</span>
        <input
          className="min-h-12 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-lg text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
          type="search"
          placeholder={t("Try roti, dal, poha, paneer…")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
      </label>
      {error && debounced ? (
        <p className="text-sm text-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}
      {searching && visible.length === 0 && visibleRecipes.length === 0 ? (
        <p className="text-stone-600">{t("Searching…")}</p>
      ) : null}
      {!searching &&
      debounced &&
      visible.length === 0 &&
      visibleRecipes.length === 0 &&
      !error ? (
        <p className="text-stone-600">
          {t("No foods found for “")}
          {debounced}
          {t("”. Try another spelling.")}
        </p>
      ) : null}
      {visibleRecipes.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {visibleRecipes.map((recipe) => (
            <li key={recipe.id}>
              <button
                type="button"
                onClick={() => onOpenRecipe(recipe)}
                className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-emerald-50/60 px-4 py-3 text-left ring-1 ring-emerald-200 transition hover:ring-emerald-400"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-stone-900">
                      {recipe.name}
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                      {t("My recipe")}
                    </span>
                  </span>
                  <span className="block text-sm text-stone-500">
                    {t("1 serving")}
                  </span>
                </span>
                {
                  <span className="shrink-0 font-semibold text-stone-800">
                    {recipe.perServing.energyKcal} {t(" kcal")}
                  </span>
                }
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {visible.length > 0 ? <FoodList foods={visible} onOpen={onOpen} /> : null}
    </>
  );
}

function FoodList({
  foods,
  onOpen,
}: {
  foods: FoodSummary[];
  onOpen: (id: string) => void;
}) {
  useLocale();
  return (
    <ul className="flex flex-col gap-2">
      {foods.map((food) => {
        const kcal = defaultPortionKcal(food);
        const unit = food.defaultUnit;
        return (
          <li key={food.id}>
            <button
              type="button"
              onClick={() => onOpen(food.id)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-stone-200 transition hover:ring-amber-300"
            >
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-stone-900">
                    {foodName(food)}
                  </span>
                  {food.isFavorite ? (
                    <span className="text-amber-500" aria-label={t("Favorite")}>
                      <Star size={16} fill="currentColor" />
                    </span>
                  ) : null}
                  <FoodDataBadge food={food} />
                  {food.matchesDiet === false ? <DietMismatchBadge /> : null}
                </span>
                <span className="block text-sm text-stone-500">
                  {food.brand ? `${food.brand} · ` : ""}
                  {unit
                    ? `${defaultQuantityFor(unit)} ${unitLabel(unit.name)}`
                    : t("No portion info")}
                </span>
                {food.source === "OPEN_FOOD_FACTS" ? (
                  <OpenFoodFactsCredit barcode={food.barcode} />
                ) : null}
              </span>
              {kcal !== null ? (
                <span className="shrink-0 text-right font-semibold text-stone-800">
                  {kcal} {t(" kcal")}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ScanTab({ onFound }: { onFound: (food: FoodDetail) => void }) {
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
    <div className="flex flex-col gap-4 rounded-3xl bg-white/85 p-5 ring-1 ring-amber-100">
      <BarcodeScanner
        onDetected={(detected) => {
          setCode(detected);
          void lookup(detected);
        }}
      />
      <form className="flex flex-col gap-2" onSubmit={onSubmit}>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-stone-700">
            {t("Or type the barcode")}
          </span>
          <input
            className="min-h-12 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-lg tracking-wider text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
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
          className="min-h-12 rounded-2xl border border-stone-200 bg-white px-4 py-3 font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
        >
          {looking ? t("Looking up…") : t("Look up barcode")}
        </button>
      </form>
      {message ? (
        <p
          className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-stone-700"
          role="status"
        >
          {t(message)}
        </p>
      ) : null}
      <p className="text-xs text-stone-500">
        {t(
          "Packaged foods are looked up in Open Food Facts, a free community database.",
        )}
      </p>
    </div>
  );
}
