import { t, useLocale, locale } from "../i18n/index.ts";
import type { MacroAmounts, NutritionSnapshot } from "@poshan/shared";

const BARS = [
  {
    key: "proteinG",
    get label() {
      return t("Protein");
    },
    eaten: "proteinG",
    color: "bg-day-protein",
  },
  {
    key: "carbsG",
    get label() {
      return t("Carbs");
    },
    eaten: "carbsG",
    color: "bg-day-carbs",
  },
  {
    key: "fatG",
    get label() {
      return t("Fat");
    },
    eaten: "fatG",
    color: "bg-day-fat",
  },
] as const;

/** Calories eaten vs target plus simple protein/carbs/fat bars. */
export function DayProgress({
  totals,
  targets,
  remaining,
}: {
  totals: NutritionSnapshot;
  targets: MacroAmounts | null;
  remaining: MacroAmounts | null;
}) {
  useLocale();
  const kcalPct = targets
    ? Math.min(100, (totals.energyKcal / targets.caloriesKcal) * 100)
    : 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-label-stone-500">{t("Eaten")}</p>
          <p className="text-3xl font-semibold text-label-stone-900">
            {totals.energyKcal.toLocaleString(locale())} {t(" kcal")}
          </p>
        </div>
        {remaining ? (
          <div className="text-right">
            <p className="text-sm text-label-stone-500">
              {remaining.caloriesKcal >= 0 ? t("Remaining") : t("Over by")}
            </p>
            <p className="text-2xl font-semibold text-label-amber-700">
              {Math.abs(remaining.caloriesKcal).toLocaleString(locale())}{" "}
              {t(" kcal")}
            </p>
          </div>
        ) : null}
      </div>
      {targets ? (
        <div
          className="h-3 overflow-hidden rounded-full bg-tint-stone-100"
          aria-hidden
        >
          <div
            className="h-full rounded-full bg-indicator-amber-500 transition-all duration-500"
            style={{ width: `${kcalPct}%` }}
          />
        </div>
      ) : null}
      <div className="grid grid-cols-3 gap-3">
        {BARS.map((bar) => {
          const eaten = totals[bar.eaten];
          const target = targets?.[bar.key] ?? 0;
          const pct = target > 0 ? Math.min(100, (eaten / target) * 100) : 0;
          return (
            <div key={bar.key}>
              <div className="flex justify-between text-xs text-label-stone-600">
                <span className="font-medium">{t(bar.label)}</span>
                <span>
                  {Math.round(eaten)}
                  {target ? `/${target}` : ""} {t(" g")}
                </span>
              </div>
              <div
                className="mt-1 h-2 overflow-hidden rounded-full bg-tint-stone-100"
                aria-hidden
              >
                <div
                  className={`h-full rounded-full ${bar.color} transition-all duration-500`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
