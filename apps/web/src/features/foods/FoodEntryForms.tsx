import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Plus, Pencil, Trash2, Zap, Check, X } from "lucide-react";
import {
  FOOD_ILLUSTRATIONS,
  foodIcon,
  MyFoodInputSchema,
  hasEnergyMismatch,
  type FoodDetail,
  type MealType,
  type MyFoodInput,
} from "@poshan/shared";
import type { CreateMealRequest, MealResponse } from "@poshan/shared";
import { mealWriteStale, useMealWriteScope, useMealWriteStatus } from "../../lib/meal-write.ts";
import { api } from "../../lib/api.ts";
import { t, useLocale, errorMessage } from "../../i18n/index.ts";
import { FoodIcon } from "../../components/FoodIcon.tsx";
import { Button } from "../../components/ui.tsx";
import { parsePortionInput } from "./detail-math.ts";
import { quickAddEstimate } from "./library.ts";

const fields = [
  ["energyKcal", "Calories (kcal)"],
  ["proteinG", "Protein (g)"],
  ["carbsG", "Carbs (g)"],
  ["fatG", "Fat (g)"],
  ["fiberG", "Fibre (g)"],
] as const;
const inputClass =
  "min-h-11 w-full rounded-lg border border-border bg-surface px-3";
const emptyFood: MyFoodInput = {
  name: "",
  iconId: "plate",
  servingName: "piece",
  servingGrams: 40,
  energyKcal: 0,
  proteinG: 0,
  carbsG: 0,
  fatG: 0,
};

/** Quick-add numbers may be 0 (unlike portions); comma decimals accepted. */
function parseQuickAddField(text: string, max: number): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed === "0" || /^0?[.,]0*$/.test(trimmed)) return 0;
  const value = parsePortionInput(trimmed);
  return value !== null && value <= max ? value : null;
}

export function QuickAddForm({
  mealType,
  createMeal,
  onLogged,
}: {
  mealType: MealType;
  createMeal: (body: CreateMealRequest, current: () => boolean) => Promise<MealResponse>;
  onLogged: () => void;
}) {
  useLocale();
  const capture = useMealWriteScope();
  const writeBlocked = useMealWriteStatus() !== null;
  const [name, setName] = useState("");
  const [values, setValues] = useState({
    energyKcal: "",
    proteinG: "",
    carbsG: "",
    fatG: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parsed = {
    energyKcal: parseQuickAddField(values.energyKcal, 10000),
    proteinG: parseQuickAddField(values.proteinG, 1000),
    carbsG: parseQuickAddField(values.carbsG, 1000),
    fatG: parseQuickAddField(values.fatG, 1000),
  };
  const estimate = quickAddEstimate(
    parsed.proteinG,
    parsed.carbsG,
    parsed.fatG,
  );
  const anyMacroFilled =
    parsed.proteinG !== null || parsed.carbsG !== null || parsed.fatG !== null;
  const mismatch =
    estimate !== null &&
    estimate > 0 &&
    anyMacroFilled &&
    parsed.energyKcal !== null &&
    Math.abs(parsed.energyKcal - estimate) / estimate > 0.2;
  const invalidField = (
    ["energyKcal", "proteinG", "carbsG", "fatG"] as const
  ).some((key) => values[key].trim() !== "" && parsed[key] === null);
  const canSubmit = parsed.energyKcal !== null && !invalidField;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    const current = capture();
    setBusy(true);
    setError("");
    try {
      await createMeal({
        mealType,
        items: [
          {
            quickAdd: true,
            name: name.trim() || undefined,
            energyKcal: parsed.energyKcal ?? 0,
            proteinG: parsed.proteinG ?? 0,
            carbsG: parsed.carbsG ?? 0,
            fatG: parsed.fatG ?? 0,
          },
        ],
      }, current);
      if (!current()) return;
      setName("");
      setValues({ energyKcal: "", proteinG: "", carbsG: "", fatG: "" });
      onLogged();
    } catch (error) {
      if (!mealWriteStale(error)) setError(
        error instanceof Error ? errorMessage(error.message) : t("Could not log this meal."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <label className="block text-sm font-semibold">
        {t("Name (optional)")}
        <input
          className={inputClass}
          value={name}
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {fields
          .filter(([key]) => key !== "fiberG")
          .map(([key, label]) => (
            <label key={key} className="text-sm font-semibold">
              {t(label)}
              <input
                className={inputClass}
                type="text"
                inputMode="decimal"
                required={key === "energyKcal"}
                aria-label={t(label)}
                value={values[key as keyof typeof values]}
                onChange={(event) =>
                  setValues((previous) => ({
                    ...previous,
                    [key]: event.target.value,
                  }))
                }
              />
            </label>
          ))}
      </div>
      {estimate !== null && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span aria-live="polite">
            {t("Estimated calories from macros: {{value1}} kcal", {
              value1: estimate,
            })}
          </span>
          <button
            type="button"
            className="min-h-9 rounded-full border border-border px-3 font-semibold text-ink"
            onClick={() =>
              setValues((previous) => ({
                ...previous,
                energyKcal: String(estimate),
              }))
            }
          >
            {t("Use estimate")}
          </button>
        </div>
      )}
      {mismatch && (
        <p role="status" className="text-sm text-muted">
          {t("Your calories and macros don't quite match.")}
        </p>
      )}
      {invalidField && (
        <p role="status" className="text-sm text-muted">
          {t("Enter a valid amount above zero.")}
        </p>
      )}
      {error && <p role="alert">{errorMessage(error)}</p>}
      <Button disabled={busy || writeBlocked || !canSubmit} type="submit">
        <Zap size={18} />
        {t("Log Quick add")}
      </Button>
    </form>
  );
}

export function MyFoodsPage() {
  useLocale();
  const [foods, setFoods] = useState<FoodDetail[]>([]);
  const [draft, setDraft] = useState<MyFoodInput | null>(null);
  const [editing, setEditing] = useState<string | undefined>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    setFoods((await api.myFoods()).items);
  }
  useEffect(() => {
    void api
      .myFoods()
      .then((response) => setFoods(response.items))
      .catch(() => setError(t("Could not load this food.")));
  }, []);
  function edit(food: FoodDetail) {
    const unit = food.defaultUnit!;
    const factor = unit.gramsPerUnit / 100;
    const nutrients = food.nutrientsPer100g!;
    setEditing(food.id);
    setDraft({
      name: food.nameEn,
      iconId: foodIcon(food),
      servingName: unit.name,
      servingGrams: unit.gramsPerUnit,
      energyKcal: nutrients.energyKcal * factor,
      proteinG: nutrients.proteinG * factor,
      carbsG: nutrients.carbsG * factor,
      fatG: nutrients.fatG * factor,
      fiberG: nutrients.fiberG === null ? undefined : nutrients.fiberG * factor,
    });
    setError("");
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const parsed = MyFoodInputSchema.safeParse(draft);
    if (!parsed.success) {
      setError(t("Check serving weight and nutrition values."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.saveMyFood(parsed.data, editing);
      await load();
      setDraft(null);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : t("Could not save food."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    setBusy(true);
    try {
      await api.deleteMyFood(id);
      await load();
    } catch {
      setError(t("Could not delete food."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="app-page space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="font-heading text-2xl font-bold">{t("My foods")}</h1>
        <Link to="/profile">{t("Profile")}</Link>
      </header>
      {!draft && (
        <Button
          onClick={() => {
            setEditing(undefined);
            setDraft({ ...emptyFood });
            setError("");
          }}
        >
          <Plus size={18} />
          {t("Create food")}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-label-red-800">
          {errorMessage(error)}
        </p>
      )}
      {draft && (
        <form
          onSubmit={(event) => void save(event)}
          className="space-y-4"
          aria-label={t("Food editor")}
        >
          <label className="block font-semibold">
            {t("Food name")}
            <input
              required
              maxLength={100}
              className={inputClass}
              value={draft.name}
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
          </label>
          <fieldset>
            <legend className="mb-2 font-semibold">{t("Food icon")}</legend>
            <div className="grid max-h-56 grid-cols-5 gap-2 overflow-y-auto sm:grid-cols-6">
              {FOOD_ILLUSTRATIONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  aria-label={t("Choose icon {{icon}}", { icon })}
                  title={t("Choose icon {{icon}}", { icon })}
                  aria-pressed={draft.iconId === icon}
                  className={`grid size-11 place-items-center rounded-lg border-2 ${draft.iconId === icon ? "border-mango-deep bg-mango-wash" : "border-transparent"}`}
                  onClick={() => setDraft({ ...draft, iconId: icon })}
                >
                  <FoodIcon food={{ iconId: icon }} size={32} />
                </button>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <label className="font-semibold">
              {t("Serving name")}
              <input
                className={inputClass}
                required
                maxLength={40}
                value={draft.servingName}
                onChange={(event) =>
                  setDraft({ ...draft, servingName: event.target.value })
                }
              />
            </label>
            <label className="font-semibold">
              {t("Serving weight (g)")}
              <input
                className={inputClass}
                required
                type="number"
                min="0.1"
                max={10000}
                step="any"
                value={draft.servingGrams}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    servingGrams: Number(event.target.value),
                  })
                }
              />
            </label>
          </div>
          <fieldset>
            <legend className="mb-2 font-semibold">
              {t("Nutrition per serving")}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              {fields.map(([key, label]) => (
                <label key={key} className="text-sm font-semibold">
                  {t(label)}
                  <input
                    className={inputClass}
                    required={key !== "fiberG"}
                    type="number"
                    min={0}
                    step="any"
                    value={draft[key] ?? ""}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        [key]:
                          event.target.value === "" && key === "fiberG"
                            ? undefined
                            : Number(event.target.value),
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </fieldset>
          {hasEnergyMismatch(draft) && (
            <p role="status" className="text-sm text-label-amber-800">
              {t(
                "Calories differ from the macros by over 15%. Check the values; you can still save.",
              )}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="submit" disabled={busy}>
              <Check size={18} />
              {t("Save food")}
            </Button>
            <Button variant="outline" onClick={() => setDraft(null)}>
              <X size={18} />
              {t("Cancel")}
            </Button>
          </div>
        </form>
      )}
      <ul className="divide-y divide-border">
        {foods.map((food) => (
          <li key={food.id} className="flex items-center gap-3 py-3">
            <FoodIcon food={food} />
            <span className="min-w-0 flex-1 wrap-break-word font-semibold">
              {food.nameEn}
            </span>
            <button
              type="button"
              disabled={busy}
              className="icon-button"
              aria-label={t("Edit {{name}}", { name: food.nameEn })}
              title={t("Edit {{name}}", { name: food.nameEn })}
              onClick={() => edit(food)}
            >
              <Pencil size={18} />
            </button>
            <button
              type="button"
              disabled={busy}
              className="icon-button"
              aria-label={t("Delete {{name}}", { name: food.nameEn })}
              title={t("Delete {{name}}", { name: food.nameEn })}
              onClick={() => void remove(food.id)}
            >
              <Trash2 size={18} />
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
