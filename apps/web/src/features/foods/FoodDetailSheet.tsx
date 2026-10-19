import { errorMessage } from "../../i18n/index.ts";
import { foodName } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Minus, Plus, Star } from "lucide-react";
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
import { MealTypePicker } from "../../components/MealTypePicker.tsx";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { Button, Card, Chip, ProgressBar } from "../../components/ui.tsx";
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

function FoodIllustration({ name }: { name: string }) {
  useLocale();
  const bread = /roti|paratha|bhakri|thepla|dosa/i.test(name);
  return (
    <svg
      width="150"
      height="104"
      viewBox="0 0 160 110"
      role="img"
      aria-label={
        bread ? t("Flatbread illustration") : t("Serving bowl illustration")
      }
    >
      {bread ? (
        <>
          <ellipse cx="80" cy="85" rx="65" ry="16" fill="#E9E3D8" />
          <ellipse
            cx="80"
            cy="67"
            rx="56"
            ry="26"
            fill="#E3B879"
            stroke="#BF8746"
            strokeWidth="2"
          />
          {[
            [53, 62],
            [85, 50],
            [103, 70],
            [70, 78],
          ].map(([cx, cy]) => (
            <ellipse key={cx} cx={cx} cy={cy} rx="5" ry="3" fill="#996837" />
          ))}
        </>
      ) : (
        <>
          <path
            d="M62 30C56 22 68 18 62 8M82 28C76 20 88 16 82 6M102 30C96 22 108 18 102 8"
            fill="none"
            stroke="#D8CBB6"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <ellipse cx="80" cy="102" rx="28" ry="5" fill="#C9C0B2" />
          <path
            d="M18 50H142C142 82 114 100 80 100C46 100 18 82 18 50Z"
            fill="#D5CDC0"
          />
          <ellipse cx="80" cy="50" rx="62" ry="12" fill="#E9E3D8" />
          <ellipse cx="80" cy="51" rx="54" ry="9" fill="#E9B53A" />
          <circle cx="66" cy="49" r="2.6" fill="#B23A1E" />
          <circle cx="92" cy="53" r="2.4" fill="#B23A1E" />
          <path d="M100 47l5-3 1 5zM56 54l5-2 0 5z" fill="#3E9B5F" />
        </>
      )}
    </svg>
  );
}
export function FoodDetailSheet({
  food,
  onClose,
  onToggleFavorite,
  onAddToLog,
}: {
  food: FoodDetail;
  onClose: () => void;
  onToggleFavorite: (food: FoodDetail) => Promise<void>;
  onAddToLog: (input: AddToLogInput) => Promise<void>;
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const unit = units.find((entry) => entry.id === unitId) ?? initial;
  const quantity = Number(text);
  const portion =
    food.nutrientsPer100g && quantity > 0 && Number.isFinite(quantity)
      ? calculatePortionNutrition(
          food.nutrientsPer100g,
          quantity,
          unit.gramsPerUnit,
        )
      : null;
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
      await onAddToLog({ food, quantity, unitName: unit.name, mealType: meal });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not log this food"),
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
  const step = defaultQuantityFor(unit) === 100 ? 10 : 0.5;
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40"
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
          <button
            className="icon-button ml-auto"
            disabled={busy}
            onClick={() => void favorite()}
            aria-pressed={food.isFavorite}
            aria-label={
              food.isFavorite
                ? t("Remove from favorites")
                : t("Add to favorites")
            }
            title={t("Favorite")}
          >
            <Star size={22} fill={food.isFavorite ? "#F6A93B" : "none"} />
          </button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-1">
          <Card className="flex flex-col items-center gap-1 text-center">
            <FoodIllustration name={food.nameEn} />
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
          <Card>
            <h3 className="mb-3 text-sm font-bold text-muted">
              {t("Portion")}
            </h3>
            <div className="flex flex-wrap gap-2">
              {units.map((entry) => (
                <Chip
                  key={entry.id}
                  selected={entry.id === unit.id}
                  onClick={() => {
                    setUnitId(entry.id);
                    setText(String(defaultQuantityFor(entry)));
                  }}
                >
                  {entry.name === "g" ? t("Grams") : unitLabel(entry.name)}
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
                  type="number"
                  step={step}
                  min="0"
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
            <div className="flex flex-1 flex-col gap-2">
              {(
                [
                  { key: "proteinG", label: t("Protein"), color: "#1F7A6B" },
                  { key: "carbsG", label: t("Carbs"), color: "#E3B230" },
                  { key: "fatG", label: t("Fat"), color: "#8C4A6E" },
                ] as const
              ).map((macro) => (
                <div key={macro.key}>
                  <p className="flex justify-between text-sm font-semibold">
                    <span>{t(macro.label)}</span>
                    <span>
                      {portion?.display[macro.key] ?? 0} {t(" g")}
                    </span>
                  </p>
                  <ProgressBar
                    value={portion?.display[macro.key] ?? 0}
                    max={targets?.[macro.key] ?? 100}
                    color={macro.color}
                    label={t(macro.label)}
                  />
                </div>
              ))}
            </div>
          </Card>
          <MealTypePicker value={meal} onChange={setMeal} />
          <div className="flex items-center gap-2 rounded-[20px] bg-mint-wash p-3">
            <BuddyAvatar
              type={buddy?.buddyType}
              name={buddy?.buddyName}
              size={44}
            />
            <p className="text-sm font-semibold text-[#17503E]">
              {buddy?.buddyName}
              {t(": A little check-in, one meal at a time.")}
            </p>
          </div>
        </div>
        <Button
          disabled={busy || !portion}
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
          <p role="alert" className="text-red-700">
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
