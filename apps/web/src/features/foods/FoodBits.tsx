import { t, useLocale } from "../../i18n/index.ts";
import { BadgeCheck } from "lucide-react";
import type { FoodSummary } from "@poshan/shared";

export function UnverifiedBadge() {
  useLocale();
  return (
    <span
      className="inline-flex items-center rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600 ring-1 ring-stone-200"
      title={t("Nutrition values are estimates and have not been checked yet")}
    >
      {t("Estimate")}
    </span>
  );
}

export function FoodDataBadge({
  food,
}: {
  food: Pick<FoodSummary, "dataStatus" | "sourceName" | "sourceCode">;
}) {
  useLocale();
  if (food.dataStatus === "USER_ENTERED")
    return (
      <span className="text-xs font-medium text-protein">{t("My food")}</span>
    );
  if (food.dataStatus === "EXPERT_VERIFIED") {
    return (
      <span
        className="inline-flex items-center gap-1 text-xs font-medium text-green-800"
        title={t("Nutrition data reviewed by an expert")}
      >
        <BadgeCheck size={14} aria-hidden="true" />
        {t("Verified")}
      </span>
    );
  }
  if (food.dataStatus === "SOURCED") {
    return (
      <span
        className="text-xs font-medium text-stone-600"
        title={t("{{value1}} {{value2}}: sourced, not expert verified", {
          value1: food.sourceName ?? "Dataset",
          value2: food.sourceCode ?? "",
        })}
      >
        {t("Source: ")}
        {food.sourceName ?? "dataset"}
      </span>
    );
  }
  return <UnverifiedBadge />;
}

export function DietMismatchBadge() {
  useLocale();
  return (
    <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-rose-100">
      {t("Not in your diet")}
    </span>
  );
}

/** Attribution required for Open Food Facts data (ODbL). */
export function OpenFoodFactsCredit({ barcode }: { barcode: string | null }) {
  useLocale();
  return (
    <p className="text-xs text-stone-500">
      {t("Data from")}{" "}
      <a
        className="underline"
        href={
          barcode
            ? `https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`
            : "https://world.openfoodfacts.org"
        }
        target="_blank"
        rel="noopener noreferrer"
      >
        {t("Open Food Facts")}
      </a>
    </p>
  );
}
