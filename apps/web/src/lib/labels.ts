import { t } from "../i18n/index.ts";
import type {
  ActivityLevel,
  DietType,
  GoalType,
  Language,
  Sex,
} from "@poshan/shared";

/** Display labels and copy shared by onboarding, home and profile screens. */

export const SEX_OPTIONS: { value: Sex; label: string }[] = [
  {
    value: "FEMALE",
    get label() {
      return t("Female");
    },
  },
  {
    value: "MALE",
    get label() {
      return t("Male");
    },
  },
  {
    value: "OTHER",
    get label() {
      return t("Other");
    },
  },
  {
    value: "PREFER_NOT_TO_SAY",
    get label() {
      return t("Prefer not to say");
    },
  },
];

export const ACTIVITY_OPTIONS: {
  value: ActivityLevel;
  label: string;
  hint: string;
}[] = [
  {
    value: "SEDENTARY",
    get label() {
      return t("Mostly sitting");
    },
    get hint() {
      return t("Desk job, little exercise");
    },
  },
  {
    value: "LIGHT",
    get label() {
      return t("Lightly active");
    },
    get hint() {
      return t("Walks or light exercise 1–3 days a week");
    },
  },
  {
    value: "MODERATE",
    get label() {
      return t("Moderately active");
    },
    get hint() {
      return t("Exercise 3–5 days a week");
    },
  },
  {
    value: "ACTIVE",
    get label() {
      return t("Very active");
    },
    get hint() {
      return t("Hard exercise 6–7 days a week");
    },
  },
  {
    value: "VERY_ACTIVE",
    get label() {
      return t("Athlete level");
    },
    get hint() {
      return t("Physical job or training twice a day");
    },
  },
];

export const DIET_OPTIONS: { value: DietType; label: string }[] = [
  {
    value: "VEGETARIAN",
    get label() {
      return t("Vegetarian");
    },
  },
  {
    value: "EGGETARIAN",
    get label() {
      return t("Eggetarian");
    },
  },
  {
    value: "NON_VEGETARIAN",
    get label() {
      return t("Non-vegetarian");
    },
  },
  {
    value: "JAIN",
    get label() {
      return t("Jain");
    },
  },
  {
    value: "VEGAN",
    get label() {
      return t("Vegan");
    },
  },
];

export const GOAL_OPTIONS: { value: GoalType; label: string; hint: string }[] =
  [
    {
      value: "FAT_LOSS",
      get label() {
        return t("Lose fat");
      },
      get hint() {
        return t("Gently, at a safe pace");
      },
    },
    {
      value: "MAINTENANCE",
      get label() {
        return t("Stay where I am");
      },
      get hint() {
        return t("Eat well and feel good");
      },
    },
    {
      value: "MUSCLE_GAIN",
      get label() {
        return t("Build muscle");
      },
      get hint() {
        return t("A small, steady surplus");
      },
    },
    {
      value: "RECOMPOSITION",
      get label() {
        return t("Recomposition");
      },
      get hint() {
        return t("Lose a little fat, gain some muscle");
      },
    },
  ];

export const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  {
    value: "EN",
    get label() {
      return t("English");
    },
  },
  {
    value: "HI",
    get label() {
      return t("हिन्दी (Hindi)");
    },
  },
  {
    value: "MR",
    get label() {
      return t("मराठी (Marathi)");
    },
  },
];

export function labelFor<T extends string>(
  options: { value: T; label: string }[],
  value: T | null | undefined,
): string {
  return options.find((o) => o.value === value)?.label ?? "—";
}

/** Friendly names for portion units in pickers and result rows. */
export const UNIT_LABELS: Record<string, string> = {
  katori: "katori (bowl)",
  plate: "plate",
  piece: "piece",
  glass: "glass",
  cup: "cup",
  spoon: "spoon",
  handful: "handful",
  serving: "serving",
  pack: "pack",
  g: "g",
  ml: "ml",
};

export function unitLabel(name: string): string {
  return t(UNIT_LABELS[name] ?? name);
}

export const MEDICAL_DISCLAIMER =
  "Poshan gives general wellness guidance, not medical advice. If you are pregnant, have a medical condition, or take medication, please check with a doctor before changing how you eat.";
