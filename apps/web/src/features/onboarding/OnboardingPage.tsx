import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale, locale } from "../../i18n/index.ts";
import i18n, { setLanguage } from "../../i18n/index.ts";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  DateOfBirthSchema,
  DisplayNameSchema,
  HeightCmSchema,
  OnboardingCompleteRequestSchema,
  WeightKgSchema,
  ageFromDateOfBirth,
  checkGoalAllowed,
  getGentleHabits,
  BuddySettingsSchema,
  type BuddySettings,
  parseDateOfBirth,
  type ActivityLevel,
  type DietType,
  type GoalType,
  type Language,
  type OnboardingCompleteResponse,
  type Sex,
} from "@poshan/shared";
import { Companion } from "../../components/Companion.tsx";
import { BuddyPicker } from "../../components/BuddyPicker.tsx";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { api, loadMe, useAuthStore } from "../../lib/api.ts";
import {
  ACTIVITY_OPTIONS,
  DIET_OPTIONS,
  GOAL_OPTIONS,
  LANGUAGE_OPTIONS,
  MEDICAL_DISCLAIMER,
  SEX_OPTIONS,
} from "../../lib/labels.ts";

const STEPS = [
  "buddy",
  "name",
  "consent",
  "dob",
  "sex",
  "height",
  "weight",
  "activity",
  "diet",
  "goal",
  "language",
] as const;
type StepId = (typeof STEPS)[number];

type Answers = {
  displayName: string;
  consentHealth: boolean;
  dateOfBirth: string;
  sex: Sex | null;
  heightUnit: "cm" | "ft";
  heightCm: string;
  heightFt: string;
  heightIn: string;
  weightKg: string;
  activityLevel: ActivityLevel | null;
  dietType: DietType | null;
  goalType: GoalType | null;
  language: Language;
  buddy: BuddySettings;
};

function heightInCm(a: Answers): number {
  if (a.heightUnit === "cm") return Number(a.heightCm);
  const totalInches = Number(a.heightFt || 0) * 12 + Number(a.heightIn || 0);
  return Math.round(totalInches * 2.54 * 10) / 10;
}

function ageOf(dateOfBirth: string): number | null {
  return parseDateOfBirth(dateOfBirth) ? ageFromDateOfBirth(dateOfBirth) : null;
}

function firstIssue(result: {
  success: boolean;
  error?: { issues: { message: string }[] };
}) {
  return result.success
    ? null
    : (result.error?.issues[0]?.message ?? t("Please check this answer"));
}

function validateStep(step: StepId, a: Answers): string | null {
  switch (step) {
    case "name":
      return firstIssue(DisplayNameSchema.safeParse(a.displayName));
    case "consent":
      return a.consentHealth
        ? null
        : t("Please agree so we can save your details safely.");
    case "dob":
      return firstIssue(DateOfBirthSchema.safeParse(a.dateOfBirth));
    case "sex":
      return a.sex ? null : t("Please pick one option.");
    case "height":
      return firstIssue(HeightCmSchema.safeParse(heightInCm(a)));
    case "weight":
      return firstIssue(WeightKgSchema.safeParse(Number(a.weightKg)));
    case "activity":
      return a.activityLevel ? null : t("Please pick one option.");
    case "diet":
      return a.dietType ? null : t("Please pick one option.");
    case "goal": {
      if (!a.goalType) return t("Please pick a goal.");
      const check = checkGoalAllowed(a.goalType, a.dateOfBirth);
      return "reason" in check ? check.reason : null;
    }
    case "language":
      return null;
    case "buddy":
      return firstIssue(BuddySettingsSchema.safeParse(a.buddy));
  }
}

export function OnboardingPage() {
  useLocale();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [stepIndex, setStepIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<OnboardingCompleteResponse | null>(null);
  const [answers, setAnswers] = useState<Answers>({
    displayName:
      user?.displayName && !user.displayName.startsWith("+")
        ? user.displayName
        : "",
    consentHealth: false,
    dateOfBirth: "",
    sex: null,
    heightUnit: "cm",
    heightCm: "",
    heightFt: "",
    heightIn: "",
    weightKg: "",
    activityLevel: null,
    dietType: null,
    goalType: null,
    language: i18n.language.toUpperCase() as Language,
    buddy: { buddyType: "MANGO", buddyName: "Mango ji" },
  });

  const step = STEPS[stepIndex] ?? "buddy";
  const firstName = answers.displayName.trim().split(/\s+/)[0] || "friend";
  const age = ageOf(answers.dateOfBirth);

  function update<K extends keyof Answers>(key: K, value: Answers[K]) {
    if (key === "language" && typeof value === "string") setLanguage(value);
    setAnswers((prev) => ({ ...prev, [key]: value }));
    setError(null);
  }

  function onBack() {
    setError(null);
    setStepIndex((i) => Math.max(0, i - 1));
  }

  async function onNext() {
    const problem = validateStep(step, answers);
    if (problem) {
      setError(problem);
      return;
    }
    if (stepIndex < STEPS.length - 1) {
      setStepIndex((i) => i + 1);
      return;
    }
    await submit();
  }

  async function submit() {
    const parsed = OnboardingCompleteRequestSchema.safeParse({
      consentHealth: answers.consentHealth,
      displayName: answers.displayName,
      dateOfBirth: answers.dateOfBirth,
      sex: answers.sex,
      heightCm: heightInCm(answers),
      weightKg: Number(answers.weightKg),
      activityLevel: answers.activityLevel,
      dietType: answers.dietType,
      goalType: answers.goalType,
      language: answers.language,
      ...answers.buddy,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? t("Please check your answers"),
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      setResult(await api.completeOnboarding(parsed.data));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("Could not save your answers");
      if (message.toLowerCase().includes("already complete")) {
        await loadMe();
        navigate("/", { replace: true });
        return;
      }
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function goHome() {
    try {
      await loadMe();
    } finally {
      navigate("/", { replace: true });
    }
  }

  if (result) {
    return <PlanReady result={result} name={firstName} onContinue={goHome} />;
  }

  const messages: Record<StepId, string> = {
    name: t(
      "Hi, I'm {{value1}}! I'll help you eat smarter without the homework. What should I call you?",
      { value1: answers.buddy.buddyName },
    ),
    consent: t("Before we talk about you, a quick promise about your data."),
    dob: t(
      "Lovely to meet you, {{value1}}! When is your birthday? Your age helps me keep your plan safe.",
      { value1: firstName },
    ),
    sex: t("This helps me estimate how much energy your body uses."),
    height: t("How tall are you?"),
    weight: t(
      "And your weight today? No judgement — it's just a starting point.",
    ),
    activity: t("How active is a normal week for you?"),
    diet: t("What do you usually eat?"),
    goal: t("What would you like to work towards?"),
    language: t("Which language feels most comfortable?"),
    buddy: t("Pick your food buddy"),
  };

  return (
    <main className="app-page min-h-svh">
      <header className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          disabled={stepIndex === 0}
          className="min-h-11 rounded-2xl px-3 text-sm font-semibold text-label-stone-700 transition hover:bg-control/70 disabled:invisible"
        >
          {t("← Back")}
        </button>
        <ol
          className="flex gap-1.5"
          aria-label={t("Step {{value1}} of {{value2}}", {
            value1: stepIndex + 1,
            value2: STEPS.length,
          })}
        >
          {STEPS.map((id, i) => (
            <li
              key={id}
              className={`h-2 rounded-full transition-all ${
                i === stepIndex
                  ? "w-5 bg-indicator-amber-500"
                  : i < stepIndex
                    ? "w-2 bg-indicator-amber-300"
                    : "w-2 bg-tint-stone-200"
              }`}
            />
          ))}
        </ol>
        <span className="w-16" aria-hidden />
      </header>

      <section key={step} className="poshan-fade-in mt-8 flex flex-1 flex-col">
        {step !== "buddy" && (
          <Companion
            buddy={answers.buddy}
            message={messages[step]}
            mood={step === "consent" ? "thinking" : "happy"}
          />
        )}

        <div className="mt-6 flex flex-col gap-3">
          {step === "name" ? (
            <TextInput
              label={t("Your name")}
              value={answers.displayName}
              onChange={(v) => update("displayName", v)}
              autoComplete="given-name"
              onEnter={onNext}
            />
          ) : null}

          {step === "consent" ? (
            <ConsentCard
              checked={answers.consentHealth}
              onChange={(v) => update("consentHealth", v)}
            />
          ) : null}

          {step === "dob" ? (
            <TextInput
              label={t("Date of birth")}
              type="date"
              value={answers.dateOfBirth}
              onChange={(v) => update("dateOfBirth", v)}
              max={new Date().toISOString().slice(0, 10)}
              onEnter={onNext}
            />
          ) : null}

          {step === "sex" ? (
            <ChoiceList
              options={SEX_OPTIONS}
              value={answers.sex}
              onSelect={(v) => update("sex", v)}
            />
          ) : null}

          {step === "height" ? (
            <HeightInput answers={answers} update={update} onEnter={onNext} />
          ) : null}

          {step === "weight" ? (
            <TextInput
              label={t("Weight (kg)")}
              type="number"
              inputMode="decimal"
              value={answers.weightKg}
              onChange={(v) => update("weightKg", v)}
              onEnter={onNext}
            />
          ) : null}

          {step === "activity" ? (
            <ChoiceList
              options={ACTIVITY_OPTIONS}
              value={answers.activityLevel}
              onSelect={(v) => update("activityLevel", v)}
            />
          ) : null}

          {step === "diet" ? (
            <ChoiceList
              options={DIET_OPTIONS}
              value={answers.dietType}
              onSelect={(v) => update("dietType", v)}
            />
          ) : null}

          {step === "goal" ? (
            <>
              <ChoiceList
                options={GOAL_OPTIONS.map((o) =>
                  o.value === "FAT_LOSS" && age !== null && age < 18
                    ? { ...o, disabled: true, hint: "Available from age 18" }
                    : o,
                )}
                value={answers.goalType}
                onSelect={(v) => update("goalType", v)}
              />
              {age !== null && age < 18 ? (
                <p className="text-sm text-label-stone-600">
                  {t(
                    "While you are still growing, we focus on healthy habits instead of weight loss.",
                  )}
                </p>
              ) : null}
            </>
          ) : null}

          {step === "language" ? (
            <>
              <ChoiceList
                options={LANGUAGE_OPTIONS}
                value={answers.language}
                onSelect={(v) => update("language", v)}
              />
              <p className="text-sm text-label-stone-500">
                {t("The screens are available in Hindi and Marathi.")}
              </p>
            </>
          ) : null}

          {step === "buddy" && (
            <BuddyPicker
              value={answers.buddy}
              onChange={(value) => update("buddy", value)}
            />
          )}
        </div>

        {error ? (
          <p className="mt-4 text-sm text-label-red-700" role="alert">
            {errorMessage(error)}
          </p>
        ) : null}

        <div className="mt-auto pt-8">
          <button
            type="button"
            onClick={() => void onNext()}
            disabled={submitting}
            className="min-h-12 w-full rounded-2xl bg-indicator-amber-600 px-4 py-3 text-base font-semibold text-primary-foreground transition hover:bg-indicator-amber-700 disabled:opacity-60"
          >
            {submitting
              ? t("Making your plan…")
              : step === "buddy"
                ? t("Meet {{value1}}", { value1: answers.buddy.buddyName })
                : stepIndex === STEPS.length - 1
                  ? t("Make my plan")
                  : t("Next")}
          </button>
        </div>
      </section>
    </main>
  );
}

function PlanReady({
  result,
  name,
  onContinue,
}: {
  result: OnboardingCompleteResponse;
  name: string;
  onContinue: () => void;
}) {
  useLocale();
  const targets = result.macroTarget;
  return (
    <main className="poshan-fade-in mx-auto flex min-h-svh w-full max-w-md flex-col px-4 py-10">
      <div className="flex items-center gap-3">
        <BuddyAvatar
          type={result.companion.buddyType}
          name={result.companion.buddyName}
          mood="celebrating"
        />
        <h1 className="text-2xl font-bold">
          {t("Your plan is ready, ")}
          {name}!
        </h1>
      </div>
      <div className="mt-6 rounded-3xl bg-surface/85 p-6 shadow-sm ring-1 ring-line-amber-100">
        <>
          <h1 className="text-2xl font-semibold text-label-stone-900">
            {t("Your first daily targets")}
          </h1>
          <TargetGrid
            calories={targets.caloriesKcal}
            protein={targets.proteinG}
            carbs={targets.carbsG}
            fat={targets.fatG}
          />
          <p className="mt-4 text-sm text-label-stone-600">
            {t(result.plan.explanation)}
          </p>
        </>
      </div>
      <p className="mt-4 text-xs text-label-stone-500">{t(MEDICAL_DISCLAIMER)}</p>
      <button
        type="button"
        onClick={onContinue}
        className="mt-auto min-h-12 w-full rounded-2xl bg-indicator-amber-600 px-4 py-3 text-base font-semibold text-primary-foreground transition hover:bg-indicator-amber-700"
      >
        {t("Go to Home")}
      </button>
    </main>
  );
}

export function TargetGrid({
  calories,
  protein,
  carbs,
  fat,
  compact = false,
}: {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  compact?: boolean;
}) {
  useLocale();
  const items = [
    {
      label: t("Calories"),
      value: `${calories.toLocaleString(locale())} kcal`,
      tone: "bg-tint-amber-100 text-label-amber-900",
    },
    {
      label: t("Protein"),
      value: `${protein} g`,
      tone: "bg-tint-emerald-100 text-label-emerald-900",
    },
    {
      label: t("Carbs"),
      value: `${carbs} g`,
      tone: "bg-tint-yellow-100 text-label-yellow-900",
    },
    {
      label: t("Fat"),
      value: `${fat} g`,
      tone: "bg-tint-orange-100 text-label-orange-900",
    },
  ];
  return (
    <dl
      className={`mt-3 grid gap-2 ${compact ? "grid-cols-4" : "grid-cols-2"}`}
    >
      {items.map((item) => (
        <div
          key={t(item.label)}
          className={`rounded-2xl ${compact ? "p-2" : "p-4"} ${item.tone}`}
        >
          <dt className={`${compact ? "text-xs" : "text-sm"} font-medium`}>
            {t(item.label)}
          </dt>
          <dd
            className={`mt-1 font-heading ${compact ? "text-base" : "text-xl"} font-bold`}
          >
            {compact ? item.value.replace(" kcal", "") : item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function HabitList({
  dietType,
}: {
  dietType: DietType | null | undefined;
}) {
  useLocale();
  return (
    <ul className="mt-4 flex flex-col gap-2">
      {getGentleHabits(dietType).map((habit) => (
        <li
          key={habit}
          className="rounded-2xl bg-tint-emerald-50 px-4 py-3 text-label-stone-800"
        >
          {habit}
        </li>
      ))}
    </ul>
  );
}

function ConsentCard({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  useLocale();
  return (
    <div className="rounded-3xl bg-surface/85 p-5 text-label-stone-700 shadow-sm ring-1 ring-line-amber-100">
      <h2 className="text-lg font-semibold text-label-stone-900">
        {t("Your health data, in simple words")}
      </h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
        <li>
          <strong>{t("What we store:")}</strong>{" "}
          {t(
            " your date of birth, sex, height, weight, activity level, diet type and goal.",
          )}
        </li>
        <li>
          <strong>{t("Why:")}</strong>{" "}
          {t(" to work out safe calorie and protein targets for you.")}
        </li>
        <li>
          <strong>{t("Who sees it:")}</strong>{" "}
          {t(
            " only you. We never share your weight or body data with friends or advertisers.",
          )}
        </li>
        <li>
          {t(
            "You can download your data or delete your account from your Profile.",
          )}
        </li>
      </ul>
      <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-tint-amber-50 px-4 py-3">
        <input
          type="checkbox"
          className="size-5 accent-mango-deep"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="text-sm font-medium text-label-stone-900">
          {t("I agree to Poshan storing my health data for these reasons.")}
        </span>
      </label>
    </div>
  );
}

function HeightInput({
  answers,
  update,
  onEnter,
}: {
  answers: Answers;
  update: <K extends keyof Answers>(key: K, value: Answers[K]) => void;
  onEnter: () => void;
}) {
  useLocale();
  return (
    <>
      <div className="flex gap-2" role="group" aria-label={t("Height unit")}>
        {(["cm", "ft"] as const).map((unit) => (
          <button
            key={unit}
            type="button"
            onClick={() => update("heightUnit", unit)}
            aria-pressed={answers.heightUnit === unit}
            className={`min-h-11 flex-1 rounded-2xl px-4 text-sm font-semibold ring-1 transition ${
              answers.heightUnit === unit
                ? "bg-indicator-amber-500 text-primary-foreground ring-line-amber-500"
                : "bg-control text-label-stone-700 ring-line-stone-200"
            }`}
          >
            {unit === "cm" ? t("Centimetres") : t("Feet & inches")}
          </button>
        ))}
      </div>
      {answers.heightUnit === "cm" ? (
        <TextInput
          label={t("Height (cm)")}
          type="number"
          inputMode="decimal"
          value={answers.heightCm}
          onChange={(v) => update("heightCm", v)}
          onEnter={onEnter}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <TextInput
            label={t("Feet")}
            type="number"
            inputMode="numeric"
            value={answers.heightFt}
            onChange={(v) => update("heightFt", v)}
            onEnter={onEnter}
          />
          <TextInput
            label={t("Inches")}
            type="number"
            inputMode="numeric"
            value={answers.heightIn}
            onChange={(v) => update("heightIn", v)}
            onEnter={onEnter}
          />
        </div>
      )}
    </>
  );
}

export function ChoiceList<T extends string>({
  options,
  value,
  onSelect,
}: {
  options: { value: T; label: string; hint?: string; disabled?: boolean }[];
  value: T | null;
  onSelect: (value: T) => void;
}) {
  useLocale();
  return (
    <div className="flex flex-col gap-2" role="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={option.disabled}
            onClick={() => onSelect(option.value)}
            className={`min-h-12 rounded-2xl px-4 py-3 text-left ring-1 transition disabled:cursor-not-allowed disabled:opacity-50 ${
              selected
                ? "bg-indicator-amber-500 text-primary-foreground ring-line-amber-500"
                : "bg-control text-label-stone-800 ring-line-stone-200 hover:ring-line-amber-300"
            }`}
          >
            <span className="block font-semibold">{t(option.label)}</span>
            {option.hint ? (
              <span
                className={`block text-sm ${selected ? "text-selected-hint" : "text-label-stone-500"}`}
              >
                {t(option.hint)}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function TextInput({
  label,
  value,
  onChange,
  type = "text",
  inputMode,
  autoComplete,
  max,
  onEnter,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  inputMode?: "text" | "decimal" | "numeric";
  autoComplete?: string;
  max?: string;
  onEnter?: () => void;
}): ReactNode {
  useLocale();
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-label-stone-700">{label}</span>
      <input
        className="min-h-12 rounded-2xl border border-control-border bg-control px-4 py-3 text-lg text-label-stone-900 outline-none ring-line-amber-500/30 focus:ring-2"
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        autoFocus
      />
    </label>
  );
}
