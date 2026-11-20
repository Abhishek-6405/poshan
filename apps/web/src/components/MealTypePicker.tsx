import { t, useLocale } from "../i18n/index.ts";
import { MEAL_TYPES, type MealType } from "@poshan/shared";
import { MEAL_TYPE_LABELS } from "../lib/day.ts";

export function MealTypePicker({
  value,
  onChange,
}: {
  value: MealType;
  onChange: (value: MealType) => void;
}) {
  useLocale();
  return (
    <div
      className="grid grid-cols-4 gap-2"
      role="radiogroup"
      aria-label={t("Meal")}
    >
      {MEAL_TYPES.map((type) => (
        <button
          key={type}
          type="button"
          role="radio"
          aria-checked={value === type}
          onClick={() => onChange(type)}
          className={`min-h-12 rounded-2xl border-2 text-sm font-semibold transition ${
            value === type
              ? "border-mango-deep bg-mango-wash text-ink"
              : "border-control-border bg-control text-muted"
          }`}
        >
          {t(MEAL_TYPE_LABELS[type])}
        </button>
      ))}
    </div>
  );
}
