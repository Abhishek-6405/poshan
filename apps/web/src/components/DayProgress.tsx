import { t, useLocale, locale } from "../i18n/index.ts";
import type { MacroAmounts, NutritionSnapshot } from "@poshan/shared";

export function DayProgress({ totals, targets, remaining }: {
  totals: NutritionSnapshot; targets: MacroAmounts | null; remaining: MacroAmounts | null;
}) {
  useLocale();
  const columns = [
    { label: t("Calories"), value: totals.energyKcal, target: targets?.caloriesKcal, color: "var(--color-calories)", unit: t("kcal") },
    { label: t("Protein"), value: totals.proteinG, target: targets?.proteinG, color: "var(--color-protein)", unit: t("g") },
    { label: t("Fat"), value: totals.fatG, target: targets?.fatG, color: "var(--color-fat)", unit: t("g") },
    { label: t("Carbs"), value: totals.carbsG, target: targets?.carbsG, color: "var(--color-carbs)", unit: t("g") },
  ];
  return (
    <div className="diary-macros">
      <div className="diary-macro-columns">
        {columns.map((column) => {
          const target = column.target && column.target > 0 ? column.target : null;
          const percent = target ? Math.max(0, Math.min(100, column.value / target * 100)) : 0;
          return (
            <div key={column.label} className="diary-macro-column">
              <span className="text-xs text-muted">{column.label}</span>
              <strong>{Math.round(column.value).toLocaleString(locale())} / {target ? Math.round(target).toLocaleString(locale()) : "—"}</strong>
              <span className="text-xs text-muted">{column.unit}</span>
              <div className="diary-macro-track" role="progressbar" aria-label={column.label}
                aria-valuemin={0} aria-valuemax={target ?? 100} aria-valuenow={target ? Math.max(0, Math.min(target, column.value)) : 0}
                aria-valuetext={target ? undefined : t("No target")}
                style={{ background: `color-mix(in srgb, ${column.color} 16%, var(--color-surface))` }}>
                <div style={{ width: `${percent}%`, background: column.color }} />
              </div>
            </div>
          );
        })}
      </div>
      {remaining && <p className="mt-3 text-xs text-muted">
        {remaining.caloriesKcal >= 0 ? t("Remaining") : t("Over by")}{" "}
        {Math.abs(Math.round(remaining.caloriesKcal)).toLocaleString(locale())} {t("kcal")}
      </p>}
    </div>
  );
}
