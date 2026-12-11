import { errorMessage } from "../../i18n/index.ts";
import { FoodIcon } from "../../components/FoodIcon.tsx";
import { foodName } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { mealWriteStale, useMealWriteScope, useMealWriteStatus } from "../../lib/meal-write.ts";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Minus, Pencil, Plus, Share2, Star } from "lucide-react";
import {
  calculatePortionNutrition,
  sortPortionUnits,
  type FoodDetail,
  type MealType,
} from "@poshan/shared";
import { useAuthStore } from "../../lib/api.ts";
import {
  currentMealType,
  useTimezone,
  MEAL_TYPE_LABELS,
} from "../../lib/day.ts";
import { unitLabel } from "../../lib/labels.ts";
import { defaultQuantityFor } from "./portion.ts";
import {
  carbBreakdown,
  impactOnTargets,
  macroCalorieShares,
  parsePortionInput,
  type TargetImpact,
} from "./detail-math.ts";
import { MealTypePicker } from "../../components/MealTypePicker.tsx";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { Button, Card, Chip } from "../../components/ui.tsx";
import {
  OpenFoodFactsCredit,
  DietMismatchBadge,
  FoodDataBadge,
} from "./FoodBits.tsx";
export type AddToLogInput = {
  food: FoodDetail;
  quantity: number;
  unitName: string;
  mealType: MealType;
};

export function FoodDetailSheet({
  food,
  onClose,
  onToggleFavorite,
  onAddToLog,
}: {
  food: FoodDetail;
  onClose: () => void;
  onToggleFavorite: (food: FoodDetail) => Promise<void>;
  onAddToLog: (input: AddToLogInput, current: () => boolean) => Promise<void>;
}) {
  useLocale();
  const buddy = useAuthStore((state) => state.me?.companion);
  const targets = useAuthStore((state) => state.me?.currentTarget);
  const timezone = useTimezone();
  const units = sortPortionUnits(
    food.servingUnits.some((unit) => unit.name === "g")
      ? food.servingUnits
      : [
          ...food.servingUnits,
          { id: "g", name: "g", gramsPerUnit: 1, isDefault: false },
        ],
  );
  const initial =
    units.find((unit) => unit.id === food.defaultUnit?.id) ??
    units.find((unit) => unit.name === "g")!;
  const [unitId, setUnitId] = useState(initial.id);
  const [text, setText] = useState(String(defaultQuantityFor(initial)));
  const [meal, setMeal] = useState<MealType>(() => currentMealType(timezone));
  const capture = useMealWriteScope(food.id);
  const writeBlocked = useMealWriteStatus() !== null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const unit = units.find((entry) => entry.id === unitId) ?? initial;
  const parsed = parsePortionInput(text);
  const quantity = parsed ?? 0;
  const portion =
    food.nutrientsPer100g && parsed !== null
      ? calculatePortionNutrition(
          food.nutrientsPer100g,
          parsed,
          unit.gramsPerUnit,
        )
      : null;
  const shares = macroCalorieShares(
    portion?.exact.proteinG ?? 0,
    portion?.exact.carbsG ?? 0,
    portion?.exact.fatG ?? 0,
  );
  const impacts = impactOnTargets(
    {
      energyKcal: portion?.exact.energyKcal ?? 0,
      proteinG: portion?.exact.proteinG ?? 0,
      carbsG: portion?.exact.carbsG ?? 0,
      fatG: portion?.exact.fatG ?? 0,
    },
    targets,
  );
  const breakdown =
    food.nutrientsPer100g && parsed !== null
      ? carbBreakdown(food.nutrientsPer100g, parsed * unit.gramsPerUnit)
      : null;
  const canShare =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function";
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const dialog = closeRef.current?.closest('[role="dialog"]');
        const nodes = Array.from(
          dialog?.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input, select, a",
          ) ?? [],
        );
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);
  async function log() {
    if (!portion) return;
    setBusy(true);
    try {
      await onAddToLog({ food, quantity, unitName: unit.name, mealType: meal }, capture());
    } catch (err) {
      if (!mealWriteStale(err)) setError(
        err instanceof Error ? errorMessage(err.message) : t("Could not log this food"),
      );
      setBusy(false);
    }
  }
  async function favorite() {
    setBusy(true);
    try {
      await onToggleFavorite(food);
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!portion) return;
    const text = `${foodName(food)}: ${t(
      "{{kcal}} kcal · {{protein}}P · {{fat}}F · {{carbs}}C",
      {
        kcal: portion.display.energyKcal,
        protein: portion.display.proteinG,
        fat: portion.display.fatG,
        carbs: portion.display.carbsG,
      },
    )}`;
    try {
      await navigator.share({ text });
    } catch {
      // Sharing was cancelled; nothing to do.
    }
  }
  const step = defaultQuantityFor(unit) === 100 ? 10 : 0.5;
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-sheet-title"
        className="food-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-3">
          <button
            ref={closeRef}
            onClick={onClose}
            className="icon-button"
            aria-label={t("Back")}
          >
            <ArrowLeft size={22} />
          </button>
          <h2 className="text-xl font-bold">{t("Add to your day")}</h2>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-1">
          <Card className="flex flex-col items-center gap-1 text-center">
            <FoodIcon
              food={food}
              size={160}
              label={t("{{name}} illustration", { name: foodName(food) })}
            />
            <h1 id="food-sheet-title" className="text-[28px] font-extrabold">
              {foodName(food)}
            </h1>
            <p className="text-muted">
              {[food.nameHi, food.nameMr].filter(Boolean).join(" · ")}
            </p>
            {food.brand && <p className="text-muted">{food.brand}</p>}
            <FoodDataBadge food={food} />
            {food.dataStatus === "SOURCED" && food.reviewNote && (
              <details className="max-w-full text-left text-xs text-muted">
                <summary className="min-h-8 cursor-pointer py-2">
                  {t("Source details")}
                  {food.sourceCode ? `: ${food.sourceCode}` : ""}
                </summary>
                <p className="break-words pb-2">{food.reviewNote}</p>
              </details>
            )}
            {food.matchesDiet === false && <DietMismatchBadge />}
          </Card>
          <div className="detail-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => void favorite()}
              aria-pressed={food.isFavorite}
              aria-label={
                food.isFavorite
                  ? t("Remove from favorites")
                  : t("Add to favorites")
              }
            >
              <Star
                size={18}
                fill={food.isFavorite ? "var(--color-mango)" : "none"}
                aria-hidden="true"
              />
              {t("Favorite")}
            </button>
            {canShare && (
              <button
                type="button"
                disabled={!portion}
                onClick={() => void share()}
              >
                <Share2 size={18} aria-hidden="true" />
                {t("Share")}
              </button>
            )}
            {food.isMyFood && (
              <Link to="/my-foods">
                <Pencil size={18} aria-hidden="true" />
                {t("Edit in My Foods")}
              </Link>
            )}
          </div>
          <Card>
            <h3 className="mb-3 text-sm font-bold text-muted">
              {t("Portion")}
            </h3>
            <div className="detail-unit-row">
              {units.map((entry) => (
                <Chip
                  key={entry.id}
                  selected={entry.id === unit.id}
                  onClick={() => {
                    setUnitId(entry.id);
                    setText(String(defaultQuantityFor(entry)));
                  }}
                >
                  <span className="flex items-center gap-1">
                    {entry.id === unit.id && (
                      <Check size={14} aria-hidden="true" />
                    )}
                    {entry.name === "g" ? t("Grams") : unitLabel(entry.name)}
                  </span>
                </Chip>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <button
                aria-label={t("Less")}
                className="icon-button !bg-mango-wash"
                onClick={() => setText(String(Math.max(step, quantity - step)))}
              >
                <Minus size={20} />
              </button>
              <label className="flex min-w-0 flex-1 items-center gap-1 font-heading text-xl font-bold">
                <span className="sr-only">{t("Quantity")}</span>
                <input
                  aria-label={t("Quantity")}
                  type="text"
                  inputMode="decimal"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  className="w-16 bg-transparent text-center"
                />
                <span>{unitLabel(unit.name)}</span>
              </label>
              <button
                aria-label={t("More")}
                className="icon-button !bg-mango-wash"
                onClick={() => setText(String(quantity + step))}
              >
                <Plus size={20} />
              </button>
            </div>
            {text.trim() !== "" && parsed === null && (
              <p role="status" className="mt-2 text-sm text-muted">
                {t("Enter a valid amount above zero.")}
              </p>
            )}
            <p className="mt-2 text-right text-sm text-muted">
              {t("about ")}
              {portion?.grams ?? 0} {t(" g")}
            </p>
          </Card>
          <Card className="flex items-center gap-4" aria-live="polite">
            <div>
              <strong className="font-heading text-[40px] leading-none">
                {portion?.display.energyKcal ?? 0}
              </strong>
              <p className="text-sm text-muted">{t("kcal")}</p>
            </div>
            <div className="detail-macro-pills">
              {(
                [
                  { key: "protein", label: t("Protein"), letter: "P", color: "var(--color-protein)" },
                  { key: "fat", label: t("Fat"), letter: "F", color: "var(--color-fat)" },
                  { key: "carbs", label: t("Carbs"), letter: "C", color: "var(--color-carbs)" },
                ] as const
              ).map((pill) => (
                <span
                  key={pill.key}
                  className="detail-pill"
                  style={{ "--pill-color": pill.color } as CSSProperties}
                  aria-label={t("{{value1}}: {{value2}}% of calories", {
                    value1: pill.label,
                    value2: shares[pill.key],
                  })}
                >
                  {pill.letter} {shares[pill.key]}%
                </span>
              ))}
            </div>
          </Card>
          <Card>
            <h3 className="mb-3 text-sm font-bold text-muted">
              {t("Impact on targets")}
            </h3>
            <div className="detail-rings">
              <TargetRing
                label={t("Calories")}
                amount={`${portion?.display.energyKcal ?? 0} ${t("kcal")}`}
                impact={impacts.calories}
                color="var(--color-calories)"
              />
              <TargetRing
                label={t("Protein")}
                amount={`${portion?.display.proteinG ?? 0} ${t("g")}`}
                impact={impacts.protein}
                color="var(--color-protein)"
              />
              <TargetRing
                label={t("Carbs")}
                amount={`${portion?.display.carbsG ?? 0} ${t("g")}`}
                impact={impacts.carbs}
                color="var(--color-carbs)"
              />
              <TargetRing
                label={t("Fat")}
                amount={`${portion?.display.fatG ?? 0} ${t("g")}`}
                impact={impacts.fat}
                color="var(--color-fat)"
              />
            </div>
          </Card>
          {breakdown && (
            <Card>
              <h3 className="mb-3 text-sm font-bold text-muted">
                {t("Carb breakdown")}
              </h3>
              <div className="flex flex-col gap-2">
                {(
                  [
                    { label: t("Fibre"), value: breakdown.fiberG },
                    { label: t("Sugar"), value: breakdown.sugarG },
                    { label: t("Net carbs"), value: breakdown.netCarbsG },
                  ] as const
                )
                  .filter((row) => row.value !== null)
                  .map((row) => (
                    <div key={row.label}>
                      <p className="flex justify-between text-sm font-semibold">
                        <span>{row.label}</span>
                        <span>
                          {row.value} {t(" g")}
                        </span>
                      </p>
                      <div className="detail-breakdown-track" aria-hidden="true">
                        <div
                          style={{
                            width: `${
                              breakdown.carbsG > 0
                                ? Math.min(100, (row.value! / breakdown.carbsG) * 100)
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
              </div>
            </Card>
          )}
          <MealTypePicker value={meal} onChange={setMeal} />
          <div className="flex items-center gap-2 rounded-[20px] bg-mint-wash p-3">
            <BuddyAvatar
              type={buddy?.buddyType}
              name={buddy?.buddyName}
              size={44}
            />
            <p className="text-sm font-semibold text-success">
              {buddy?.buddyName}
              {t(": A little check-in, one meal at a time.")}
            </p>
          </div>
        </div>
        <Button
          disabled={busy || writeBlocked || !portion}
          onClick={() => void log()}
          aria-label={t("Add to log")}
        >
          {busy
            ? t("Logging…")
            : t("Add to {{value1}} · {{value2}} kcal", {
                value1: t(MEAL_TYPE_LABELS[meal]),
                value2: portion?.display.energyKcal ?? 0,
              })}
        </Button>
        {error && (
          <p role="alert" className="text-danger">
            {errorMessage(error)}
          </p>
        )}
        {food.source === "OPEN_FOOD_FACTS" && (
          <OpenFoodFactsCredit barcode={food.barcode} />
        )}
      </div>
    </div>
  );
}

/** One small target ring. Static fill, so reduced motion needs no handling. */
function TargetRing({
  label,
  amount,
  impact,
  color,
}: {
  label: string;
  amount: string;
  impact: TargetImpact;
  color: string;
}) {
  useLocale();
  return (
    <div
      className="detail-ring"
      role="img"
      aria-label={
        impact
          ? t("{{value1}}: {{value2}}% of your daily target", {
              value1: label,
              value2: impact.percent,
            })
          : t("{{value1}}: no daily target yet", { value1: label })
      }
    >
      <span
        className="detail-ring-circle"
        style={{ "--ring-color": color } as CSSProperties}
      >
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="17" pathLength="100" />
          {impact && (
            <circle
              cx="20"
              cy="20"
              r="17"
              pathLength="100"
              className="detail-ring-fill"
              strokeDasharray={`${impact.capped} 100`}
            />
          )}
        </svg>
        <strong>{impact ? `${impact.percent}%` : "—"}</strong>
      </span>
      <span className="detail-ring-label">{label}</span>
      <span className="detail-ring-amount">{amount}</span>
    </div>
  );
}
