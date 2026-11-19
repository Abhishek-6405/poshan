import { t, useLocale, locale } from "../i18n/index.ts";
import { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { DaySummary } from "@poshan/shared";
import { thaliFill } from "./thali-fill.ts";
export function Thali({ day }: { day: DaySummary }) {
  useLocale();
  const id = useId();
  const reduce = useReducedMotion();
  const target = day.targets;
  const circumference = 2 * Math.PI * 116;
  const ratio = target
    ? Math.min(1, day.totals.energyKcal / target.caloriesKcal)
    : 0;
  const macros = [
    { key: "proteinG", label: t("Protein"), color: "var(--color-protein)", cx: 80 },
    { key: "carbsG", label: t("Carbs"), color: "var(--color-carbs)", cx: 130 },
    { key: "fatG", label: t("Fat"), color: "var(--color-fat)", cx: 180 },
  ] as const;
  return (
    <div>
      <svg
        viewBox="0 0 260 260"
        className="mx-auto my-2 w-full max-w-65"
        role="img"
        aria-label={t("{{value1}} of {{value2}} kcal eaten. {{value3}}", {
          value1: day.totals.energyKcal,
          value2: target?.caloriesKcal ?? 0,
          value3: macros
            .map((macro) =>
              t("{{value1}} {{value2}} of {{value3}} grams", {
                value1: macro.label,
                value2: day.totals[macro.key],
                value3: target?.[macro.key] ?? 0,
              }),
            )
            .join(", "),
        })}
      >
        <defs>
          {macros.map((macro) => (
            <clipPath key={macro.key} id={`${id}-${macro.key}`}>
              <circle cx={macro.cx} cy="172" r="24" />
            </clipPath>
          ))}
        </defs>
        <circle cx="130" cy="130" r="128" fill="var(--color-thali-plate)" />
        <circle
          cx="130"
          cy="130"
          r="116"
          fill="none"
          stroke="var(--color-thali-track)"
          strokeWidth="13"
        />
        <motion.circle
          cx="130"
          cy="130"
          r="116"
          fill="none"
          stroke="var(--color-calories)"
          strokeWidth="13"
          strokeLinecap="round"
          strokeDasharray={circumference}
          transform="rotate(-90 130 130)"
          initial={{
            strokeDashoffset: reduce
              ? circumference * (1 - ratio)
              : circumference,
          }}
          animate={{ strokeDashoffset: circumference * (1 - ratio) }}
          transition={{ duration: reduce ? 0 : 0.9 }}
        />
        <circle
          cx="130"
          cy="130"
          r="100"
          fill="var(--color-thali-inner)"
          stroke="var(--color-thali-edge)"
          strokeWidth="2"
        />
        <text
          x="130"
          y="100"
          textAnchor="middle"
          fontFamily="Baloo 2"
          fontSize="38"
          fontWeight="800"
          fill="var(--color-ink)"
        >
          {Math.abs(day.remaining?.caloriesKcal ?? 0).toLocaleString(locale())}
        </text>
        <text
          x="130"
          y="122"
          textAnchor="middle"
          fontFamily="Mukta"
          fontSize="14"
          fill="var(--color-muted)"
        >
          {t(
            (day.remaining?.caloriesKcal ?? 0) < 0
              ? "kcal over of {{value1}}"
              : "kcal left of {{value1}}",
            {
              value1: target?.caloriesKcal.toLocaleString(locale()) ?? "—",
            },
          )}
        </text>
        {macros.map((macro) => {
          // Fill rises with consumed/target; attrY keeps the rectangle in
          // SVG user units (plain "y" would become a CSS-pixel transform
          // that drifts off the bowl when the chart renders scaled down).
          const fill = thaliFill(day.totals[macro.key], target?.[macro.key]);
          return (
            <g
              key={macro.key}
              role="img"
              aria-label={t("{{value1}} {{value2}} of {{value3}} grams", {
                value1: macro.label,
                value2: Math.round(day.totals[macro.key]),
                value3: target?.[macro.key] ?? 0,
              })}
            >
              <circle cx={macro.cx} cy="172" r="24" fill="var(--color-thali-bowl)" />
              <motion.rect
                x={macro.cx - 24}
                width="48"
                fill={macro.color}
                clipPath={`url(#${id}-${macro.key})`}
                initial={{
                  attrY: reduce ? 196 - fill * 48 : 196,
                  height: reduce ? fill * 48 : 0,
                }}
                animate={{ attrY: 196 - fill * 48, height: fill * 48 }}
                transition={{ duration: reduce ? 0 : 0.9 }}
              />
              <circle
                cx={macro.cx}
                cy="172"
                r="24"
                fill="none"
                stroke="var(--color-thali-bowl-edge)"
                strokeWidth="3"
              />
            </g>
          );
        })}
      </svg>
      <dl className="grid grid-cols-3 gap-2 text-center">
        {macros.map((macro) => (
          <div key={macro.key}>
            <dt className="flex items-center justify-center gap-1 text-sm text-muted">
              <span
                className="size-2 rounded-full"
                style={{ background: macro.color }}
              />
              {t(macro.label)}
            </dt>
            <dd className="font-heading text-lg font-bold">
              {Math.round(day.totals[macro.key])} / {target?.[macro.key] ?? "—"}{" "}
              {t("g")}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
