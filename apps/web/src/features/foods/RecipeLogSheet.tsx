import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { useState } from "react";
import { X } from "lucide-react";
import {
  roundSnapshotForDisplay,
  scaleSnapshot,
  type CreateMealRequest,
  type MealType,
  type Recipe,
  type RecipeSummary,
} from "@poshan/shared";
import { mealWriteStale, useMealWriteScope, useMealWriteStatus } from "../../lib/meal-write.ts";
import { api } from "../../lib/api.ts";
import { MealTypePicker } from "../../components/MealTypePicker.tsx";
import { currentMealType, useTimezone } from "../../lib/day.ts";
import { unitLabel } from "../../lib/labels.ts";
import {
  explodeRecipe,
  MAX_MEAL_ITEMS,
} from "../recipes/recipe-explode.ts";

/** Log a saved recipe by servings (e.g. 1.5). */
export function RecipeLogSheet({
  recipe,
  onClose,
  onLog,
}: {
  recipe: RecipeSummary;
  onClose: () => void;
  onLog: (body: CreateMealRequest, current: () => boolean) => Promise<void>;
}) {
  useLocale();
  const timezone = useTimezone();
  const [servingsText, setServingsText] = useState("1");
  const [mealType, setMealType] = useState<MealType>(() =>
    currentMealType(timezone),
  );
  const capture = useMealWriteScope(recipe.id);
  const writeBlocked = useMealWriteStatus() !== null;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [explode, setExplode] = useState(false);
  const [full, setFull] = useState<Recipe | null>(null);
  const [loadingRecipe, setLoadingRecipe] = useState(false);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());

  const servings = Number(servingsText);
  const valid = Number.isFinite(servings) && servings > 0 && servings <= 100;
  const portion = valid
    ? roundSnapshotForDisplay(scaleSnapshot(recipe.perServing, servings))
    : null;
  const tooMany = full !== null && full.ingredients.length > MAX_MEAL_ITEMS;
  // Unexcluded scaled quantities for the checklist labels (same order).
  const scaledAll =
    full && valid ? explodeRecipe(full, servings, new Set()).items : [];
  const exploded =
    full && valid ? explodeRecipe(full, servings, excluded) : null;

  /** Turning the switch on fetches the full recipe once. */
  async function toggleExplode(next: boolean) {
    setFetchFailed(false);
    if (!next) {
      setExplode(false);
      return;
    }
    if (full) {
      setExplode(full.ingredients.length <= MAX_MEAL_ITEMS);
      return;
    }
    setLoadingRecipe(true);
    try {
      const res = await api.getRecipe(recipe.id);
      setFull(res.recipe);
      if (res.recipe.ingredients.length <= MAX_MEAL_ITEMS) setExplode(true);
    } catch {
      // The normal logging path still works without the ingredients.
      setFetchFailed(true);
    } finally {
      setLoadingRecipe(false);
    }
  }

  function toggleIngredient(ingredientId: string) {
    setExcluded((previous) => {
      const next = new Set(previous);
      if (next.has(ingredientId)) next.delete(ingredientId);
      else next.add(ingredientId);
      return next;
    });
  }

  async function log() {
    if (!valid || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (explode && exploded) {
        if (exploded.items.length === 0) {
          setSaving(false);
          return;
        }
        await onLog({ mealType, items: exploded.items }, capture());
      } else {
        await onLog({ mealType, items: [{ recipeId: recipe.id, servings }] }, capture());
      }
    } catch (err) {
      if (!mealWriteStale(err)) setError(
        err instanceof Error ? errorMessage(err.message) : t("Could not log this recipe"),
      );
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-sheet-title"
        className="poshan-fade-in w-full max-w-lg rounded-t-3xl bg-surface p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="rounded-full bg-success-wash px-2 py-0.5 text-xs font-semibold text-success-label ring-1 ring-success-border">
              {t("My recipe")}
            </span>
            <h2
              id="recipe-sheet-title"
              className="mt-2 text-2xl font-semibold text-label-stone-900"
            >
              {recipe.name}
            </h2>
            <p className="text-sm text-label-stone-500">
              {t("Makes ")}
              {recipe.servings} {t(" servings")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close")}
            className="size-11 rounded-2xl text-xl text-label-stone-500 hover:bg-tint-stone-100"
          >
            <X size={20} />
          </button>
        </div>

        <label className="mt-5 flex flex-col gap-1.5">
          <span className="text-sm font-medium text-label-stone-700">
            {t("Servings")}
          </span>
          <input
            className="min-h-12 rounded-2xl border border-control-border bg-control px-4 text-center text-xl font-semibold outline-none ring-line-amber-500/30 focus:ring-2"
            type="number"
            inputMode="decimal"
            min="0.25"
            step="0.25"
            value={servingsText}
            onChange={(e) => setServingsText(e.target.value)}
          />
        </label>

        {portion ? (
          <p
            className="mt-3 rounded-2xl bg-tint-amber-50 p-3 text-label-stone-700"
            aria-live="polite"
          >
            {t("About ")}
            {portion.grams} {t(" g")}
            {t(
              " · {{value1}} kcal · P {{value2}} g · C {{value3}} g · F {{value4}} g",
              {
                value1: portion.energyKcal,
                value2: portion.proteinG,
                value3: portion.carbsG,
                value4: portion.fatG,
              },
            )}
          </p>
        ) : null}

        <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-label-stone-700">
          <input
            type="checkbox"
            className="size-5 accent-amber-600"
            role="switch"
            checked={explode}
            disabled={saving || loadingRecipe || tooMany}
            onChange={(event) => void toggleExplode(event.target.checked)}
          />
          {t("Log ingredients separately")}
        </label>
        {loadingRecipe && (
          <p role="status" className="text-sm text-label-stone-500">
            {t("Loading…")}
          </p>
        )}
        {tooMany && (
          <p role="status" className="text-sm text-label-stone-500">
            {t("This recipe has too many ingredients to log separately.")}
          </p>
        )}
        {fetchFailed && (
          <p role="status" className="text-sm text-label-stone-500">
            {t("Could not load the ingredients. Logging the recipe as usual.")}
          </p>
        )}
        {explode && full && (
          <div className="mt-2">
            <p className="text-xs text-label-stone-500">
              {t(
                "Amounts come from current food data and may differ slightly from the recipe total.",
              )}
            </p>
            <ul className="mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto">
              {full.ingredients.map((ingredient, index) => (
                <li key={ingredient.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-label-stone-700">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-amber-600"
                      checked={!excluded.has(ingredient.id)}
                      disabled={saving}
                      onChange={() => toggleIngredient(ingredient.id)}
                    />
                    <span className="min-w-0">
                      <span className="font-semibold">
                        {ingredient.foodName}
                      </span>
                      {scaledAll[index] && (
                        <span className="text-label-stone-500">
                          {` · ${scaledAll[index].quantity} ${unitLabel(ingredient.unitName)}`}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4">
          <MealTypePicker value={mealType} onChange={setMealType} />
        </div>
        <button
          type="button"
          onClick={() => void log()}
          disabled={
            !valid ||
            saving ||
            writeBlocked ||
            (explode && (exploded?.items.length ?? 0) === 0)
          }
          className="mt-3 min-h-12 w-full rounded-2xl bg-indicator-amber-600 px-4 py-3 font-semibold text-primary-foreground transition hover:bg-indicator-amber-700 disabled:opacity-50"
        >
          {saving ? t("Logging…") : t("Add to log")}
        </button>
        {error ? (
          <p className="mt-2 text-sm text-danger" role="alert">
            {errorMessage(error)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
