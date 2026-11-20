import { errorMessage, foodName } from "../../i18n/index.ts";
import { FoodIcon } from "../../components/FoodIcon.tsx";
import { t, useLocale, locale } from "../../i18n/index.ts";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Droplets,
  Footprints,
  Info,
  RefreshCw,
  Share2,
  Utensils,
} from "lucide-react";
import {
  addDays,
  FESTIVAL_RULES,
  FestivalModeSchema,
  habitPercent,
  type Insights,
  type LifestyleSettings,
  type PlannedMeal,
  type WeeklyPlan,
} from "@poshan/shared";
import { api, useAuthStore } from "../../lib/api.ts";
import { Button, Card, ProgressBar } from "../../components/ui.tsx";

function Back({ title }: { title: string }) {
  useLocale();
  return (
    <header className="flex items-center gap-3">
      <Link
        to="/profile"
        className="icon-button"
        aria-label={t("Back to Profile")}
      >
        <ArrowLeft size={22} />
      </Link>
      <h1 className="text-3xl font-bold">{title}</h1>
    </header>
  );
}
function message(error: unknown) {
  return error instanceof Error ? error.message : t("Please try again.");
}

export function MealPlanPage() {
  useLocale();
  const gentle = useAuthStore(
    (state) => state.me?.settings.gentleMode ?? false,
  );
  const [plan, setPlan] = useState<WeeklyPlan | null>(null);
  const [budget, setBudget] = useState("2500");
  const [day, setDay] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [alternatives, setAlternatives] = useState<{
    slot: number;
    items: PlannedMeal[];
  } | null>(null);
  const [priceText, setPriceText] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    api
      .currentPlan()
      .then((data) => {
        if (active) {
          setPlan(data);
          if (data) setBudget(String(data.budgetInr));
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(message(reason));
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  }
  async function tickGrocery(index: number, checked: boolean) {
    if (!plan) return;
    const previous = plan;
    setPlan({
      ...plan,
      grocery: plan.grocery.map((item, itemIndex) =>
        itemIndex === index ? { ...item, checked } : item,
      ),
    });
    await run(async () => {
      try {
        setPlan(await api.tickPlanGrocery(plan.id!, index, checked));
      } catch (reason) {
        setPlan(previous);
        throw reason;
      }
    });
  }
  const shareText = plan
    ? t("Poshan groceries (estimated)\n{{value1}}", {
        value1: plan.grocery
          .map(
            (item) =>
              `${item.checked ? "[x]" : "[ ]"} ${item.name}: ${item.grams} g`,
          )
          .join("\n"),
      })
    : "";
  const prices = [
    ...new Map(
      (plan?.days.flat().flatMap((meal) => meal.items) ?? [])
        .filter((item) => item.foodId)
        .map((item) => [item.foodId!, item]),
    ).values(),
  ];
  const dayMode = plan?.dayModes ? plan.dayModes[day] : plan?.mode;
  const dayTargets = plan?.dayTargets?.[day] ?? plan?.targets;
  return (
    <main className="app-page">
      <Back title={t("Your meal plan")} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            setPlan(await api.generatePlan(Number(budget)));
            setAlternatives(null);
          });
        }}
        className="space-y-3"
      >
        <label className="block font-bold">
          {t("Weekly budget (INR)")}
          <input
            className="mt-1 block min-h-11 w-full rounded-xl border border-control-border bg-control px-3"
            type="number"
            min="100"
            max="50000"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
          />
        </label>
        <Button
          className="inline-flex items-center justify-center gap-2"
          disabled={busy}
          type="submit"
        >
          <Utensils size={18} />{" "}
          {busy ? t("Building your week…") : t("Generate plan")}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-label-red-800">
          {errorMessage(error)}
        </p>
      )}
      {notice && (
        <p role="status" className="text-protein">
          {t(notice)}
        </p>
      )}
      {plan && (
        <>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-mint-wash px-3 py-2 font-bold">
              {gentle
                ? t("A balanced week for you")
                : t("{{value1}} kcal this day", {
                    value1: dayTargets?.caloriesKcal,
                  })}
            </span>
            {dayMode && (
              <span className="rounded-full bg-tint-pink-100 px-3 py-2 font-bold">
                {dayMode} {t(" · needs review")}
              </span>
            )}
          </div>
          <Card>
            <div className="flex justify-between gap-2">
              <h2 className="font-heading text-xl font-bold">
                {t("Weekly budget")}
              </h2>
              <strong>
                {t("INR ")}
                {Math.ceil(plan.costInr)} {t(" of ")}
                {plan.budgetInr}
              </strong>
            </div>
            <ProgressBar
              value={plan.costInr}
              max={plan.budgetInr}
              color="var(--color-preview-trend)"
              label={t("Estimated budget")}
            />
            <p className="mt-2 text-sm text-muted">
              {t(
                "Estimated prices and nutrition. Edit your own prices below. Ingredient estimates need review.",
              )}
            </p>
          </Card>
          <div
            role="tablist"
            aria-label={t("Plan days")}
            className="grid grid-cols-7 gap-1"
          >
            {Array.from({ length: 7 }, (_, index) => (
              <button
                key={index}
                role="tab"
                aria-selected={day === index}
                className={`min-h-14 rounded-xl px-1 text-sm font-bold ${day === index ? "bg-inverse text-cream" : "bg-control"}`}
                onClick={() => {
                  setDay(index);
                  setAlternatives(null);
                }}
              >
                {new Date(
                  `${addDays(plan.weekStart, index)}T12:00:00Z`,
                ).toLocaleDateString(locale(), {
                  weekday: "short",
                  timeZone: "UTC",
                })}
                <span className="block">
                  {addDays(plan.weekStart, index).slice(8)}
                </span>
              </button>
            ))}
          </div>
          <section
            aria-label={t("Daily meals")}
            className="divide-y divide-border rounded-3xl bg-surface px-4"
          >
            {plan.days[day].map((meal, slot) => (
              <article key={slot} className="py-4">
                <div className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-muted">
                      {t(meal.label)}
                    </p>
                    <h2 className="flex items-center gap-2 font-bold">
                      <FoodIcon food={meal} size={32} />
                      {foodName(meal)}
                    </h2>
                  </div>
                  {!gentle && (
                    <strong>
                      {Math.round(meal.caloriesKcal)} {t(" kcal")}
                    </strong>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 text-sm text-muted">
                  {meal.items.map((item, index) => (
                    <span
                      key={index}
                      className="inline-flex items-center gap-1"
                    >
                      <FoodIcon food={item} size={22} />
                      {foodName(item)} {Math.round(item.grams)} {t("g")}
                    </span>
                  ))}
                </div>
                {!gentle && (
                  <p className="mt-1 text-sm">
                    {t("Estimated INR ")}
                    {Math.ceil(meal.costInr)} {t(" · P")}{" "}
                    {Math.round(meal.proteinG)} {t(" / C ")}
                    {Math.round(meal.carbsG)} {t(" / F ")}
                    {Math.round(meal.fatG)} {t(" g")}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    className="inline-flex items-center justify-center gap-2"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run(async () =>
                        setAlternatives({
                          slot,
                          items: await api.planAlternatives(
                            plan.id!,
                            day,
                            slot,
                          ),
                        }),
                      )
                    }
                  >
                    <RefreshCw size={16} /> {t(" Swap meal")}
                  </Button>
                  <Button
                    className="inline-flex items-center justify-center gap-2"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await api.logPlanMeal(plan.id!, day, slot);
                        setNotice("Meal logged in Today.");
                      })
                    }
                  >
                    <Check size={16} /> {t(" Log this meal")}
                  </Button>
                </div>
                {alternatives?.slot === slot && (
                  <div
                    aria-label={t("Swap alternatives")}
                    className="mt-3 space-y-2"
                  >
                    {alternatives.items.length ? (
                      alternatives.items.map((option) => (
                        <button
                          key={option.mainId}
                          disabled={busy}
                          className="min-h-11 w-full rounded-xl border border-control-border p-3 text-left"
                          onClick={() =>
                            void run(async () => {
                              setPlan(
                                await api.swapPlanMeal(
                                  plan.id!,
                                  day,
                                  slot,
                                  option.mainId,
                                ),
                              );
                              setAlternatives(null);
                            })
                          }
                        >
                          {foodName(option)} · {Math.round(option.caloriesKcal)}{" "}
                          {t(" kcal · estimated INR ")}
                          {Math.ceil(option.costInr)}
                        </button>
                      ))
                    ) : (
                      <p>
                        {t(
                          "No alternatives fit the current budget and variety rules.",
                        )}
                      </p>
                    )}
                  </div>
                )}
              </article>
            ))}
          </section>
          <section className="rounded-3xl bg-mango-wash p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="font-heading text-xl font-bold">
                {t("Grocery list")}
              </h2>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 items-center gap-1 font-bold text-mango-deep"
              >
                <Share2 size={16} /> {t(" Share on WhatsApp")}
              </a>
            </div>
            {plan.grocery.map((item, index) => (
              <label
                key={foodName(item)}
                className="flex min-h-11 items-center gap-3"
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  disabled={busy}
                  onChange={(event) =>
                    void tickGrocery(index, event.target.checked)
                  }
                />
                <span className={item.checked ? "line-through text-muted" : ""}>
                  {foodName(item)}, {item.grams} {t(" g")}
                </span>
              </label>
            ))}
          </section>
          <details>
            <summary className="min-h-11 cursor-pointer font-bold">
              {t("Your food prices (estimated per standard serving)")}
            </summary>
            <p className="text-sm text-muted">
              {t("Personal overrides affect your next generated plan only.")}
            </p>
            {prices.map((item) => (
              <form
                key={item.foodId}
                className="my-3 flex flex-wrap items-end gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    await api.saveFoodPrice(
                      item.foodId!,
                      Number(
                        priceText[item.foodId!] ?? item.standardPriceInr ?? 0,
                      ),
                    );
                    setNotice(
                      "Your price is saved. Generate again to apply it.",
                    );
                  });
                }}
              >
                <label className="min-w-0 flex-1 text-sm">
                  {foodName(item)}
                  <span className="block text-xs text-muted">
                    {item.ownPrice ? t("Your price") : t("Estimated")}
                    {t(": INR")}{" "}
                    {Math.round((item.standardPriceInr ?? 0) * 100) / 100}{" "}
                    {t(" per")} {item.servingGrams ?? 100} {t(" g serving")}
                  </span>
                  <input
                    aria-label={t("Price for {{value1}}", {
                      value1: foodName(item),
                    })}
                    className="block min-h-11 w-full rounded-xl border border-control-border bg-control px-3"
                    type="number"
                    min="0"
                    max="5000"
                    step="0.5"
                    required
                    value={
                      priceText[item.foodId!] ??
                      String(
                        Math.round((item.standardPriceInr ?? 0) * 100) / 100,
                      )
                    }
                    onChange={(event) =>
                      setPriceText({
                        ...priceText,
                        [item.foodId!]: event.target.value,
                      })
                    }
                  />
                </label>
                <Button type="submit" disabled={busy}>
                  {t("Save price")}
                </Button>
              </form>
            ))}
          </details>
        </>
      )}
    </main>
  );
}

export function InsightsPage() {
  useLocale();
  const [data, setData] = useState<Insights | null>(null);
  const [steps, setSteps] = useState("0");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .insights()
      .then((value) => {
        if (active) {
          setData(value);
          setSteps(String(value.steps));
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(message(reason));
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(action: () => Promise<Insights>) {
    setBusy(true);
    setError("");
    try {
      setData(await action());
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="app-page">
      <Back title={t("Beyond calories")} />
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">
          {t("Last 7 days · ICMR-NIN 2020 reference amounts")}
        </p>
        <span className="inline-flex items-center gap-1 rounded-full bg-tint-sky-100 px-2.5 py-1 text-xs font-semibold text-label-sky-900">
          <Info size={13} aria-hidden="true" />
          {t("needs review")}
        </span>
      </div>
      {data ? (
        <>
          <Card>
            <h2 className="mb-3 text-xl font-bold">
              {t("Vitamins and minerals")}
            </h2>
            {data.nutrients.every((nutrient) => nutrient.percent === null) ? (
              <div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-ledge"
                  aria-hidden="true"
                >
                  <div className="h-full w-1/3 rounded-full bg-border" />
                </div>
                <p className="mt-3 text-sm font-semibold text-muted">
                  {t("Log meals for a few days to see your nutrients.")}
                </p>
              </div>
            ) : (
              data.nutrients.map((nutrient, index) => {
                const color = [
                  "var(--color-nutrient-0)",
                  "var(--color-nutrient-1)",
                  "var(--color-nutrient-2)",
                  "var(--color-nutrient-3)",
                  "var(--color-nutrient-4)",
                ][index];
                const percent = Math.max(
                  0,
                  Math.min(100, nutrient.percent ?? 0),
                );
                return (
                  <div key={nutrient.key} className="mb-4 last:mb-0">
                    <div className="flex items-center gap-3">
                      <span className="w-24 shrink-0 truncate text-sm font-semibold text-muted">
                        {t(nutrient.label)}
                      </span>
                      <div
                        role="progressbar"
                        aria-label={t(nutrient.label)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percent}
                        className="h-2 min-w-0 flex-1 overflow-hidden rounded-full"
                        style={{ background: `var(--color-nutrient-track-${index})` }}
                      >
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${percent}%`, background: color }}
                        />
                      </div>
                      <span className="w-14 shrink-0 text-right text-sm font-bold">
                        {nutrient.percent === null
                          ? "—"
                          : `${nutrient.percent}%`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {nutrient.missing
                        ? t("Based on foods with data · some values are missing")
                        : t("Based on {{value1}} logged days with data", {
                            value1: nutrient.knownDays,
                          })}
                    </p>
                    {nutrient.tip && (
                      <p className="mt-2 rounded-xl bg-mango-wash p-3 text-sm">
                        {t(nutrient.tip)}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </Card>
          <div className="grid grid-cols-2 items-stretch gap-3">
            <Card className="flex flex-col">
              <Footprints size={22} className="text-label-sky-700" aria-hidden="true" />
              <div
                role="img"
                aria-label={t("{{value1}} of {{value2}} steps", {
                  value1: data.steps,
                  value2: data.settings.stepsGoal,
                })}
                style={{
                  background: `conic-gradient(var(--color-steps-ring) ${habitPercent(data.steps, data.settings.stepsGoal)}%, var(--color-steps-track) 0)`,
                }}
                className="mx-auto my-3 flex aspect-square w-full max-w-32 items-center justify-center rounded-full p-3"
              >
                <div className="flex size-full flex-col items-center justify-center rounded-full bg-surface text-center">
                  <strong className="block font-heading text-2xl">
                    {data.steps}
                  </strong>
                  <small>
                    {t("of ")}
                    {data.settings.stepsGoal}
                  </small>
                </div>
              </div>
              <form
                className="mt-auto space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(() => api.saveSteps(Number(steps)));
                }}
              >
                <label className="text-sm font-bold">
                  {t("Steps today")}
                  <input
                    className="mt-1 min-h-11 w-full rounded-xl border border-control-border px-2"
                    type="number"
                    min="0"
                    max="100000"
                    value={steps}
                    onChange={(event) => setSteps(event.target.value)}
                  />
                </label>
                <Button
                  className="w-full px-3! text-base!"
                  disabled={busy}
                  type="submit"
                >
                  {t("Save steps")}
                </Button>
              </form>
            </Card>
            <Card className="flex flex-col">
              <Droplets size={22} className="text-label-sky-700" aria-hidden="true" />
              <div className="my-3 grid grid-cols-4 gap-2">
                {Array.from(
                  { length: data.settings.waterGoalGlasses },
                  (_, index) => (
                    <Droplets
                      key={index}
                      size={22}
                      className={
                        index < data.waterGlasses
                          ? "text-label-sky-600 fill-mark-sky-200"
                          : "text-label-stone-300"
                      }
                    />
                  ),
                )}
              </div>
              <p className="mb-3 font-bold">
                {data.waterGlasses} {t(" of ")}
                {data.settings.waterGoalGlasses} {t(" glasses")}
              </p>
              <Button
                className="mt-auto w-full px-3! text-base!"
                disabled={busy}
                onClick={() => void run(() => api.addWaterGlass())}
              >
                {t("+1 glass")}
              </Button>
            </Card>
          </div>
          <Link
            to="/festival"
            className="min-h-11 py-2 font-bold text-mango-deep"
          >
            {t("Edit steps and water goals")}
          </Link>
        </>
      ) : (
        <p role="status">{t("Loading your insights…")}</p>
      )}
      {error && (
        <p role="alert" className="text-label-red-800">
          {errorMessage(error)}
        </p>
      )}
    </main>
  );
}

export function FestivalPage() {
  useLocale();
  const [settings, setSettings] = useState<LifestyleSettings | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reminder, setReminder] = useState("");
  useEffect(() => {
    api
      .planningSettings()
      .then(setSettings)
      .catch((reason: unknown) => setError(message(reason)));
  }, []);
  useEffect(() => {
    if (!settings?.fastingReminders || settings.festivalMode !== "RAMADAN")
      return;
    const check = () => {
      const hour = new Date().getHours();
      setReminder(
        hour >= 4 && hour < 6
          ? t("Sehri reminder: make time for food and water before your fast.")
          : hour >= 18 && hour < 20
            ? t("Iftar reminder: take time for food and water after your fast.")
            : t(
                "Ramadan reminders are on (local 4–6 am and 6–8 pm; check your local fasting times).",
              ),
      );
    };
    check();
    const interval = window.setInterval(check, 60000);
    return () => window.clearInterval(interval);
  }, [settings]);
  async function save() {
    if (!settings) return;
    setBusy(true);
    setError("");
    try {
      setSettings(await api.savePlanningSettings(settings));
      window.dispatchEvent(new Event("planning-settings-changed"));
      setNotice(t("Settings saved. Generate a new plan to apply changes."));
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="app-page">
      <Back title={t("Festival and fasting modes")} />
      {settings && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="block font-bold">
            {t("Festival mode")}
            <select
              className="mt-1 min-h-11 w-full rounded-xl border border-control-border bg-control px-3"
              value={settings.festivalMode ?? ""}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  festivalMode: event.target.value
                    ? FestivalModeSchema.parse(event.target.value)
                    : null,
                })
              }
            >
              <option value="">{t("Off")}</option>
              {FestivalModeSchema.options.map((mode) => (
                <option key={mode} value={mode}>
                  {t(mode)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {(["festivalStart", "festivalEnd"] as const).map((key) => (
              <label key={key} className="font-bold">
                {key === "festivalStart" ? t("Start date") : t("End date")}
                <input
                  type="date"
                  className="mt-1 min-h-11 w-full rounded-xl border border-control-border bg-control px-2"
                  value={settings[key] ?? ""}
                  onChange={(event) =>
                    setSettings({
                      ...settings,
                      [key]: event.target.value || null,
                    })
                  }
                />
              </label>
            ))}
          </div>
          {settings.festivalMode && (
            <Card>
              <strong>{t("Food lists · needs review")}</strong>
              <p className="mt-2">
                {t("Allowed: ")}
                {t(FESTIVAL_RULES[settings.festivalMode].allowed)}
              </p>
              <p className="mt-2">
                {t("Avoided: ")}
                {t(FESTIVAL_RULES[settings.festivalMode].avoided)}
              </p>
              <p className="mt-2 text-sm text-muted">
                {t(
                  "Traditions vary. Check ingredients and local fasting times. Fasting never lowers your calorie allowance.",
                )}
              </p>
            </Card>
          )}
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={settings.fastingReminders}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  fastingReminders: event.target.checked,
                })
              }
            />{" "}
            {t("Optional Ramadan reminders while the app is open")}
          </label>
          {reminder && <p role="status">{t(reminder)}</p>}
          <label className="block font-bold">
            {t("Daily steps goal")}
            <input
              type="number"
              min="1000"
              max="50000"
              className="mt-1 min-h-11 w-full rounded-xl border border-control-border bg-control px-3"
              value={settings.stepsGoal}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  stepsGoal: Number(event.target.value),
                })
              }
            />
          </label>
          <label className="block font-bold">
            {t("Daily water goal (glasses)")}
            <input
              type="number"
              min="1"
              max="20"
              className="mt-1 min-h-11 w-full rounded-xl border border-control-border bg-control px-3"
              value={settings.waterGoalGlasses}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  waterGoalGlasses: Number(event.target.value),
                })
              }
            />
          </label>
          <Button disabled={busy} type="submit">
            {t("Save settings")}
          </Button>
        </form>
      )}
      {notice && <p role="status">{t(notice)}</p>}
      {error && (
        <p role="alert" className="text-label-red-800">
          {errorMessage(error)}
        </p>
      )}
    </main>
  );
}
