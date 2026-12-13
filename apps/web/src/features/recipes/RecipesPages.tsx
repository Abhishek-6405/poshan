import { errorMessage } from "../../i18n/index.ts";
import { foodName } from "../../i18n/index.ts";
import { locale, t, useLocale } from "../../i18n/index.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  recipeNutrition,
  roundSnapshotForDisplay,
  snapshotForPortion,
  sortPortionUnits,
  type FoodDetail,
  type FoodSummary,
  type CreateMealRequest,
  type Recipe,
  type ServingUnit,
} from "@poshan/shared";
import { useDebouncedValue } from "../../hooks/useDebouncedValue.ts";
import { todayIn, useTimezone } from "../../lib/day.ts";
import { MealWriteFeedback, useMealWrite } from "../../lib/meal-write.ts";
import { dateRoute, dateText, loggingDate, validLoggingDate } from "../today/diary.ts";
import { api } from "../../lib/api.ts";
import { unitLabel } from "../../lib/labels.ts";
import { cheer, useToastStore } from "../../lib/toast.ts";
import { announceRewards } from "../../lib/rewards.ts";
import { RecipeLogSheet } from "../foods/RecipeLogSheet.tsx";
import {
  MAX_RECIPE_INGREDIENTS,
  withTimeout,
  type RecipeDraft,
} from "./recipe-draft.ts";

/** A food lookup may never hang the builder's loading screen. */
const LOOKUP_TIMEOUT_MS = 10_000;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function unitsWithGrams(units: ServingUnit[]): ServingUnit[] {
  return sortPortionUnits(
    units.some((u) => u.name === "g")
      ? units
      : [...units, { id: "g", name: "g", gramsPerUnit: 1, isDefault: false }],
  );
}

export function RecipesListPage() {
  useLocale();
  const mealWrite = useMealWrite();
  const [params] = useSearchParams();
  const loggingDay = loggingDate(params);
  const timezone = useTimezone();
  const validDay = validLoggingDate(loggingDay, todayIn(timezone));
  const diaryRoute = dateRoute("/today", loggingDay);
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logging, setLogging] = useState<Recipe | null>(null);

  useEffect(() => {
    api
      .listRecipes()
      .then((res) => setRecipes(res.recipes))
      .catch((err: unknown) =>
        setError(errorText(err, t("Could not load recipes"))),
      );
  }, []);

  async function log(body: CreateMealRequest, current: () => boolean) {
    const res = await mealWrite(body, loggingDay, timezone, (request, keyed) => api.createMeal(request, keyed), { current });
    if (!current()) return;
    setLogging(null);
    if (res.idempotencyStatus === "replayed") return;
    announceRewards(res.rewards, cheer());
  }

  if (!validDay) return (
    <main className="app-page">
      <p role="alert">{t("Choose a valid logging date.")}</p>
      <Link to={diaryRoute}>{t("Food Log")}</Link>
    </main>
  );

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col gap-4 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight text-label-stone-900">
          {t("My recipes")}
        </h1>
        <Link
          to={diaryRoute}
          className="min-h-11 rounded-2xl px-3 py-2 text-sm font-semibold text-label-amber-800 hover:bg-tint-amber-50"
        >
          {t("← Food log")}
        </Link>
      </div>
      <MealWriteFeedback />
      {loggingDay !== null && (
        <p className="text-sm text-muted">{t("Logging for {{date}}", { date: dateText(loggingDay, locale(), { day: "numeric", month: "long", year: "numeric" }) })}</p>
      )}
      <Link
        to={dateRoute("/recipes/new", loggingDay)}
        className="flex min-h-12 items-center justify-center rounded-2xl bg-indicator-amber-600 px-4 py-3 font-semibold text-primary-foreground transition hover:bg-indicator-amber-700"
      >
        {t("+ New recipe")}
      </Link>
      {error ? (
        <p className="text-sm text-label-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}
      {recipes === null ? (
        <p className="text-label-stone-600">{t("Loading…")}</p>
      ) : recipes.length === 0 ? (
        <p className="rounded-3xl bg-surface/80 p-6 text-label-stone-600 ring-1 ring-line-amber-100">
          {t(
            "Save a home recipe once (like “Mom’s rajma”) and log it by servings any time.",
          )}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {recipes.map((recipe) => (
            <li
              key={recipe.id}
              className="rounded-2xl bg-surface px-4 py-3 ring-1 ring-line-stone-200"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-label-stone-900">
                    {recipe.name}
                  </p>
                  <p className="text-sm text-label-stone-500">
                    {recipe.servings} {t(" servings · ")}
                    {recipe.ingredients.length} {t("ingredients")}
                    {t(" · {{value1}} kcal per serving", {
                      value1: recipe.perServing.energyKcal,
                    })}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Link
                    to={dateRoute(`/recipes/${recipe.id}`, loggingDay)}
                    className="flex min-h-10 items-center rounded-xl px-3 text-sm font-semibold text-label-amber-800 hover:bg-tint-amber-50"
                  >
                    {t("Edit")}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setLogging(recipe)}
                    className="min-h-10 rounded-xl bg-indicator-amber-600 px-3 text-sm font-semibold text-primary-foreground"
                  >
                    {t("Log")}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {logging ? (
        <RecipeLogSheet
          recipe={{
            id: logging.id,
            name: logging.name,
            servings: logging.servings,
            perServing: logging.perServing,
          }}
          onClose={() => setLogging(null)}
          onLog={log}
        />
      ) : null}
    </main>
  );
}

type Draft = {
  key: string;
  food: FoodDetail;
  quantityText: string;
  unitName: string;
};

export function RecipeBuilderPage() {
  useLocale();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const recipesRoute = dateRoute("/recipes", loggingDate(new URLSearchParams(location.search)));
  const showToast = useToastStore((s) => s.show);
  const [name, setName] = useState("");
  const [servingsText, setServingsText] = useState("4");
  const [notes, setNotes] = useState("");
  const [ingredients, setIngredients] = useState<Draft[]>([]);
  // A draft arrives from "Save as recipe" in the diary; apply it once.
  const draftRef = useRef<RecipeDraft | null>(
    !id
      ? ((location.state as { recipeDraft?: RecipeDraft } | null)
          ?.recipeDraft ?? null)
      : null,
  );
  const [draftNote, setDraftNote] = useState("");
  const [loading, setLoading] = useState(
    Boolean(id) || draftRef.current !== null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keySeq = useRef(0);

  useEffect(() => {
    // The ref is read, never consumed: StrictMode runs this effect twice in
    // development, and the first run is cancelled before it can finish. A
    // consumed ref would leave the second run with nothing to do and the
    // loading flag stuck on. Lookups are plain GETs, so re-running is safe.
    const draft = draftRef.current;
    if (!draft) return;
    let cancelled = false;
    void (async () => {
      try {
        const inputs = Array.isArray(draft.ingredients)
          ? draft.ingredients
          : [];
        // The same per-food lookup manual adds use, one per ingredient,
        // each bounded so the loading state always resolves.
        const results = await Promise.allSettled(
          inputs.map((ingredient) =>
            withTimeout(api.getFood(ingredient.foodId), LOOKUP_TIMEOUT_MS),
          ),
        );
        if (cancelled) return;
        const rows: Draft[] = [];
        let missing = 0;
        results.forEach((result, index) => {
          if (result.status === "fulfilled") {
            rows.push({
              key: `d${keySeq.current++}`,
              food: result.value.food,
              quantityText: String(inputs[index].quantity),
              unitName: inputs[index].unitName,
            });
          } else {
            missing += 1;
          }
        });
        setName(draft.suggestedName);
        setServingsText(String(draft.servings));
        setIngredients(rows);
        const parts: string[] = [];
        const unusable = draft.skipped + missing;
        if (unusable > 0)
          parts.push(
            t(
              "{{value1}} items could not be added because they have no linked food.",
              { value1: unusable },
            ),
          );
        if (draft.truncated > 0)
          parts.push(
            t("Only the first {{value1}} ingredients were added.", {
              value1: MAX_RECIPE_INGREDIENTS,
            }),
          );
        setDraftNote(parts.join(" "));
      } finally {
        // The builder must always leave its loading state, whatever happened.
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Runs once per mount for the draft captured at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!id) return;
    api
      .getRecipe(id)
      .then(async ({ recipe }) => {
        const foods = await Promise.all(
          recipe.ingredients.map((i) => api.getFood(i.foodId)),
        );
        setName(recipe.name);
        setServingsText(String(recipe.servings));
        setNotes(recipe.notes ?? "");
        setIngredients(
          recipe.ingredients.map((i, idx) => ({
            key: `k${idx}`,
            food: foods[idx]!.food,
            quantityText: String(i.quantity),
            unitName: i.unitName,
          })),
        );
      })
      .catch((err: unknown) =>
        setError(errorText(err, t("Could not load this recipe"))),
      )
      .finally(() => setLoading(false));
  }, [id]);

  const servings = Number(servingsText);
  const nutrition = useMemo(() => {
    const snaps = ingredients.map((i) => {
      const unit = unitsWithGrams(i.food.servingUnits).find(
        (u) => u.name === i.unitName,
      );
      const qty = Number(i.quantityText);
      return i.food.nutrientsPer100g && unit && qty > 0
        ? snapshotForPortion(i.food.nutrientsPer100g, qty, unit.gramsPerUnit)
        : { grams: 0, energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    });
    const result = recipeNutrition(snaps, servings > 0 ? servings : 1);
    return {
      total: roundSnapshotForDisplay(result.total),
      perServing: roundSnapshotForDisplay(result.perServing),
    };
  }, [ingredients, servings]);

  async function addFood(summary: FoodSummary) {
    try {
      const { food } = await api.getFood(summary.id);
      const unit = food.defaultUnit;
      setIngredients((prev) => [
        ...prev,
        {
          key: `n${keySeq.current++}`,
          food,
          quantityText:
            unit && (unit.name === "g" || unit.name === "ml") ? "100" : "1",
          unitName: unit?.name ?? "g",
        },
      ]);
    } catch (err) {
      setError(errorText(err, t("Could not add that food")));
    }
  }

  function update(key: string, patch: Partial<Draft>) {
    setIngredients((prev) =>
      prev.map((i) => (i.key === key ? { ...i, ...patch } : i)),
    );
  }

  async function save() {
    setSaving(true);
    setError(null);
    const body = {
      name,
      servings,
      notes: notes.trim() || undefined,
      ingredients: ingredients.map((i) => ({
        foodId: i.food.id,
        quantity: Number(i.quantityText),
        unitName: i.unitName,
      })),
    };
    try {
      if (id) await api.updateRecipe(id, body);
      else await api.createRecipe(body);
      showToast({
        message: id
          ? t("Recipe updated.")
          : t("Recipe saved! {{value1}}", { value1: cheer() }),
      });
      navigate(recipesRoute, { replace: true });
    } catch (err) {
      setError(errorText(err, t("Could not save this recipe")));
      setSaving(false);
    }
  }

  async function remove() {
    if (!id || !window.confirm(t("Delete “{{value1}}”?", { value1: name })))
      return;
    try {
      await api.deleteRecipe(id);
      showToast({ message: t("Recipe deleted.") });
      navigate(recipesRoute, { replace: true });
    } catch (err) {
      setError(errorText(err, t("Could not delete this recipe")));
    }
  }

  if (loading)
    return (
      <main className="flex min-h-svh items-center justify-center text-label-stone-600">
        {t("Loading…")}
      </main>
    );

  const canSave =
    name.trim() &&
    servings > 0 &&
    ingredients.length > 0 &&
    ingredients.every((i) => Number(i.quantityText) > 0);

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col gap-4 px-4 py-8 pb-24">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight text-label-stone-900">
          {id ? t("Edit recipe") : t("New recipe")}
        </h1>
        <Link
          to={recipesRoute}
          className="min-h-11 rounded-2xl px-3 py-2 text-sm font-semibold text-label-amber-800 hover:bg-tint-amber-50"
        >
          {t("Cancel")}
        </Link>
      </div>

      {draftNote && (
        <p
          role="status"
          className="rounded-2xl bg-tint-amber-50 p-3 text-sm text-label-stone-700"
        >
          {draftNote}
        </p>
      )}

      <section className="flex flex-col gap-3 rounded-3xl bg-surface/85 p-5 shadow-sm ring-1 ring-line-amber-100">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-label-stone-700">
            {t("Name")}
          </span>
          <input
            className="min-h-12 rounded-2xl border border-control-border bg-control px-4 text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("Mom’s rajma")}
            maxLength={80}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-label-stone-700">
            {t("Makes how many servings?")}
          </span>
          <input
            className="min-h-12 w-32 rounded-2xl border border-control-border bg-control px-4 text-center text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
            type="number"
            inputMode="decimal"
            min="0.5"
            step="0.5"
            value={servingsText}
            onChange={(e) => setServingsText(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-label-stone-700">
            {t("Notes (optional)")}
          </span>
          <textarea
            className="min-h-16 rounded-2xl border border-control-border bg-control px-4 py-2 text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
          />
        </label>
      </section>

      <section className="flex flex-col gap-3 rounded-3xl bg-surface/85 p-5 shadow-sm ring-1 ring-line-amber-100">
        <h2 className="text-lg font-semibold text-label-stone-900">
          {t("Ingredients")}
        </h2>
        {ingredients.length === 0 ? (
          <p className="text-sm text-label-stone-500">
            {t("Search below to add ingredients.")}
          </p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {ingredients.map((i) => (
            <li
              key={i.key}
              className="rounded-2xl bg-tint-stone-50 p-3 ring-1 ring-line-stone-200"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-label-stone-900">
                  {foodName(i.food)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setIngredients((prev) =>
                      prev.filter((p) => p.key !== i.key),
                    )
                  }
                  className="min-h-9 rounded-xl px-2 text-sm font-semibold text-label-rose-700 hover:bg-tint-rose-50"
                >
                  {t("Remove")}
                </button>
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  aria-label={t("Quantity of {{value1}}", {
                    value1: foodName(i.food),
                  })}
                  className="min-h-11 w-24 rounded-xl border border-control-border bg-control px-3 text-center"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.5"
                  value={i.quantityText}
                  onChange={(e) =>
                    update(i.key, { quantityText: e.target.value })
                  }
                />
                <select
                  aria-label={t("Unit for {{value1}}", {
                    value1: foodName(i.food),
                  })}
                  className="min-h-11 flex-1 rounded-xl border border-control-border bg-control px-3"
                  value={i.unitName}
                  onChange={(e) => update(i.key, { unitName: e.target.value })}
                >
                  {unitsWithGrams(i.food.servingUnits).map((u) => (
                    <option key={u.name} value={u.name}>
                      {unitLabel(u.name)}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          ))}
        </ul>
        <IngredientSearch onPick={(f) => void addFood(f)} />
      </section>

      {ingredients.length > 0 ? (
        <section
          className="rounded-3xl bg-tint-amber-50 p-5 ring-1 ring-line-amber-100"
          aria-live="polite"
        >
          <p className="text-sm text-label-stone-600">
            {t("Per serving (whole recipe: ")}
            {nutrition.total.energyKcal} {t(" kcal)")}
          </p>
          <p className="text-2xl font-semibold text-label-stone-900">
            {nutrition.perServing.energyKcal} {t(" kcal")}
          </p>
          <p className="text-sm text-label-stone-700">
            {t("About ")}
            {nutrition.perServing.grams} {t(" g · Protein")}{" "}
            {nutrition.perServing.proteinG} {t(" g · Carbs")}{" "}
            {nutrition.perServing.carbsG} {t(" g · Fat ")}
            {nutrition.perServing.fatG} {t(" g")}
          </p>
        </section>
      ) : null}

      {error ? (
        <p className="text-sm text-label-red-700" role="alert">
          {errorMessage(error)}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void save()}
        disabled={!canSave || saving}
        className="min-h-12 rounded-2xl bg-indicator-amber-600 px-4 py-3 font-semibold text-primary-foreground transition hover:bg-indicator-amber-700 disabled:opacity-50"
      >
        {saving ? t("Saving…") : t("Save recipe")}
      </button>
      {id ? (
        <button
          type="button"
          onClick={() => void remove()}
          className="min-h-12 rounded-2xl border border-line-rose-200 bg-control px-4 py-3 font-semibold text-label-rose-700"
        >
          {t("Delete recipe")}
        </button>
      ) : null}
    </main>
  );
}

function IngredientSearch({ onPick }: { onPick: (food: FoodSummary) => void }) {
  useLocale();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoodSummary[]>([]);
  const debounced = useDebouncedValue(query.trim(), 300);
  const requestId = useRef(0);

  useEffect(() => {
    if (!debounced) return;
    const id = ++requestId.current;
    api
      .searchFoods(debounced, 6)
      .then((res) => {
        if (id === requestId.current) setResults(res.items);
      })
      .catch(() => {
        if (id === requestId.current) setResults([]);
      });
  }, [debounced]);

  const visible = debounced ? results : [];
  return (
    <div className="flex flex-col gap-2">
      <input
        className="min-h-12 rounded-2xl border border-control-border bg-control px-4 text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
        type="search"
        placeholder={t("Add ingredient: rajma, onion, ghee…")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={t("Search ingredients")}
      />
      {visible.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {visible.map((food) => (
            <li key={food.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(food);
                  setQuery("");
                }}
                className="flex min-h-11 w-full items-center justify-between rounded-xl bg-control px-3 text-left ring-1 ring-line-stone-200 hover:ring-line-amber-300"
              >
                <span className="font-medium text-label-stone-900">
                  {foodName(food)}
                </span>
                <span className="text-sm text-label-amber-800">{t("+ Add")}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
