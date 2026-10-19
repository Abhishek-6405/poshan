import { t, useLocale } from "../i18n/index.ts";
import { motion, useReducedMotion } from "framer-motion";
import type { MacroAmounts, NutritionSnapshot } from "@poshan/shared";

const RADIUS = 34;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type Ring = {
  label: string;
  eaten: number;
  target: number;
  unit: string;
  color: string;
};

/** Animated progress rings for calories, protein, carbs and fat. */
export function MacroRings({
  totals,
  targets,
}: {
  totals: NutritionSnapshot;
  targets: MacroAmounts;
}) {
  useLocale();
  const rings: Ring[] = [
    {
      label: t("Calories"),
      eaten: totals.energyKcal,
      target: targets.caloriesKcal,
      unit: "kcal",
      color: "#f59e0b",
    },
    {
      label: t("Protein"),
      eaten: totals.proteinG,
      target: targets.proteinG,
      unit: "g",
      color: "#10b981",
    },
    {
      label: t("Carbs"),
      eaten: totals.carbsG,
      target: targets.carbsG,
      unit: "g",
      color: "#eab308",
    },
    {
      label: t("Fat"),
      eaten: totals.fatG,
      target: targets.fatG,
      unit: "g",
      color: "#f97316",
    },
  ];
  return (
    <div className="grid grid-cols-4 gap-2">
      {rings.map((ring) => (
        <RingView key={t(ring.label)} ring={ring} />
      ))}
    </div>
  );
}

function RingView({ ring }: { ring: Ring }) {
  useLocale();
  const reduceMotion = useReducedMotion();
  const pct = ring.target > 0 ? Math.min(1, ring.eaten / ring.target) : 0;
  const offset = CIRCUMFERENCE * (1 - pct);
  const label = `${ring.label}: ${Math.round(ring.eaten)} of ${ring.target} ${ring.unit}`;
  return (
    <figure
      className="flex flex-col items-center"
      aria-label={label}
      role="img"
    >
      <svg viewBox="0 0 80 80" className="w-full max-w-20 -rotate-90">
        <circle
          cx="40"
          cy="40"
          r={RADIUS}
          fill="none"
          stroke="#f5f5f4"
          strokeWidth="8"
        />
        <motion.circle
          cx="40"
          cy="40"
          r={RADIUS}
          fill="none"
          stroke={ring.color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          initial={{ strokeDashoffset: reduceMotion ? offset : CIRCUMFERENCE }}
          animate={{ strokeDashoffset: offset }}
          transition={
            reduceMotion ? { duration: 0 } : { duration: 1, ease: "easeOut" }
          }
        />
      </svg>
      <figcaption className="mt-1 text-center leading-tight">
        <span className="block text-sm font-semibold text-stone-900">
          {Math.round(ring.eaten)}
        </span>
        <span className="block text-[11px] text-stone-500">
          / {ring.target} {ring.unit}
        </span>
        <span className="block text-xs font-medium text-stone-600">
          {t(ring.label)}
        </span>
      </figcaption>
    </figure>
  );
}
