import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Droplets,
  Footprints,
  RefreshCw,
  Share2,
  Sprout,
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
  return (
    <header className="flex items-center gap-3">
      <Link to="/profile" className="icon-button" aria-label="Back to Profile">
        <ArrowLeft size={22} />
      </Link>
      <h1 className="text-3xl font-bold">{title}</h1>
    </header>
  );
}
function message(error: unknown) {
  return error instanceof Error ? error.message : "Please try again.";
}

export function MealPlanPage() {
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
    ? `Poshan groceries (estimated)\n${plan.grocery.map((item) => `${item.checked ? "[x]" : "[ ]"} ${item.name}: ${item.grams} g`).join("\n")}`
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
      <Back title="Your meal plan" />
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
          Weekly budget (INR)
          <input
            className="mt-1 block min-h-11 w-full rounded-xl border border-border bg-white px-3"
            type="number"
            min="100"
            max="50000"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
          />
        </label>
        <Button className="inline-flex items-center justify-center gap-2" disabled={busy} type="submit">
          <Utensils size={18} />{" "}
          {busy ? "Building your week…" : "Generate plan"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-protein">
          {notice}
        </p>
      )}
      {plan && (
        <>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-mint-wash px-3 py-2 font-bold">
              {gentle
                ? "A balanced week for you"
                : `${dayTargets?.caloriesKcal} kcal this day`}
            </span>
            {dayMode && (
              <span className="rounded-full bg-pink-100 px-3 py-2 font-bold">
                {dayMode} · needs review
              </span>
            )}
          </div>
          <Card>
            <div className="flex justify-between gap-2">
              <h2 className="font-heading text-xl font-bold">Weekly budget</h2>
              <strong>
                INR {Math.ceil(plan.costInr)} of {plan.budgetInr}
              </strong>
            </div>
            <ProgressBar
              value={plan.costInr}
              max={plan.budgetInr}
              color="#2F8F6F"
              label="Estimated budget"
            />
            <p className="mt-2 text-sm text-muted">
              Estimated prices and nutrition. Edit your own prices below.
              Ingredient estimates need review.
            </p>
          </Card>
          <div
            role="tablist"
            aria-label="Plan days"
            className="grid grid-cols-7 gap-1"
          >
            {Array.from({ length: 7 }, (_, index) => (
              <button
                key={index}
                role="tab"
                aria-selected={day === index}
                className={`min-h-14 rounded-xl px-1 text-sm font-bold ${day === index ? "bg-ink text-cream" : "bg-white"}`}
                onClick={() => {
                  setDay(index);
                  setAlternatives(null);
                }}
              >
                {new Date(
                  `${addDays(plan.weekStart, index)}T12:00:00Z`,
                ).toLocaleDateString("en-IN", {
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
            aria-label="Daily meals"
            className="divide-y divide-border rounded-3xl bg-white px-4"
          >
            {plan.days[day].map((meal, slot) => (
              <article key={slot} className="py-4">
                <div className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-muted">{meal.label}</p>
                    <h2 className="font-bold">{meal.name}</h2>
                  </div>
                  {!gentle && (
                    <strong>{Math.round(meal.caloriesKcal)} kcal</strong>
                  )}
                </div>
                <p className="text-sm text-muted">
                  {meal.items
                    .map((item) => `${item.name} ${Math.round(item.grams)} g`)
                    .join(" · ")}
                </p>
                {!gentle && (
                  <p className="mt-1 text-sm">
                    Estimated INR {Math.ceil(meal.costInr)} · P{" "}
                    {Math.round(meal.proteinG)} / C {Math.round(meal.carbsG)} /
                    F {Math.round(meal.fatG)} g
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
                    <RefreshCw size={16} /> Swap meal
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
                    <Check size={16} /> Log this meal
                  </Button>
                </div>
                {alternatives?.slot === slot && (
                  <div
                    aria-label="Swap alternatives"
                    className="mt-3 space-y-2"
                  >
                    {alternatives.items.length ? (
                      alternatives.items.map((option) => (
                        <button
                          key={option.mainId}
                          disabled={busy}
                          className="min-h-11 w-full rounded-xl border border-border p-3 text-left"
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
                          {option.name} · {Math.round(option.caloriesKcal)} kcal
                          · estimated INR {Math.ceil(option.costInr)}
                        </button>
                      ))
                    ) : (
                      <p>
                        No alternatives fit the current budget and variety
                        rules.
                      </p>
                    )}
                  </div>
                )}
              </article>
            ))}
          </section>
          <section className="rounded-3xl bg-mango-wash p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="font-heading text-xl font-bold">Grocery list</h2>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noreferrer"
                className="flex min-h-11 items-center gap-1 font-bold text-mango-deep"
              >
                <Share2 size={16} /> Share on WhatsApp
              </a>
            </div>
            {plan.grocery.map((item, index) => (
              <label
                key={item.name}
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
                  {item.name}, {item.grams} g
                </span>
              </label>
            ))}
          </section>
          <details>
            <summary className="min-h-11 cursor-pointer font-bold">
              Your food prices (estimated per standard serving)
            </summary>
            <p className="text-sm text-muted">
              Personal overrides affect your next generated plan only.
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
                      Number(priceText[item.foodId!] ?? item.standardPriceInr ?? 0),
                    );
                    setNotice(
                      "Your price is saved. Generate again to apply it.",
                    );
                  });
                }}
              >
                <label className="min-w-0 flex-1 text-sm">
                  {item.name}
                  <span className="block text-xs text-muted">
                    {item.ownPrice ? "Your price" : "Estimated"}: INR{" "}
                    {Math.round((item.standardPriceInr ?? 0) * 100) / 100} per{" "}
                    {item.servingGrams ?? 100} g serving
                  </span>
                  <input
                    aria-label={`Price for ${item.name}`}
                    className="block min-h-11 w-full rounded-xl border border-border bg-white px-3"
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
                  Save price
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
      <Back title="Beyond calories" />
      <p className="text-sm text-muted">
        Last 7 days · ICMR-NIN 2020 reference amounts · needs review
      </p>
      {data ? (
        <>
          <Card>
            <h2 className="mb-3 text-xl font-bold">Vitamins and minerals</h2>
            {data.nutrients.map((nutrient, index) => (
              <div key={nutrient.key} className="mb-4">
                <div className="flex justify-between gap-2 font-bold">
                  <span>{nutrient.label}</span>
                  <span>
                    {nutrient.percent === null
                      ? "No data"
                      : `${nutrient.percent}%`}
                  </span>
                </div>
                <ProgressBar
                  value={nutrient.percent ?? 0}
                  max={100}
                  color={
                    ["#8C4A6E", "#C2473A", "#E3B230", "#2B5FA8", "#2F8F6F"][
                      index
                    ]
                  }
                  label={nutrient.label}
                />
                <p className="mt-1 text-xs text-muted">
                  {nutrient.missing
                    ? "Based on foods with data · some values are missing"
                    : `Based on ${nutrient.knownDays} logged days with data`}
                </p>
                {nutrient.tip && (
                  <p className="mt-2 rounded-xl bg-mango-wash p-3 text-sm">
                    {nutrient.tip}
                  </p>
                )}
              </div>
            ))}
          </Card>
          <div className="grid grid-cols-2 gap-3">
            <Card>
              <Footprints size={22} className="text-sky-700" />
              <div
                role="img"
                aria-label={`${data.steps} of ${data.settings.stepsGoal} steps`}
                style={{
                  background: `conic-gradient(#2B5FA8 ${habitPercent(data.steps, data.settings.stepsGoal)}%, #E2ECFA 0)`,
                }}
                className="mx-auto my-3 flex aspect-square max-w-32 items-center justify-center rounded-full p-3"
              >
                <div className="flex size-full flex-col items-center justify-center rounded-full bg-white text-center">
                  <strong className="block font-heading text-2xl">
                    {data.steps}
                  </strong>
                  <small>of {data.settings.stepsGoal}</small>
                </div>
              </div>
              <ProgressBar
                value={habitPercent(data.steps, data.settings.stepsGoal)}
                max={100}
                color="#2B5FA8"
                label="Steps progress"
              />
              <form
                className="mt-3 space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(() => api.saveSteps(Number(steps)));
                }}
              >
                <label className="text-sm font-bold">
                  Steps today
                  <input
                    className="mt-1 min-h-11 w-full rounded-xl border border-border px-2"
                    type="number"
                    min="0"
                    max="100000"
                    value={steps}
                    onChange={(event) => setSteps(event.target.value)}
                  />
                </label>
                <Button className="w-full px-3! text-base!" disabled={busy} type="submit">
                  Save steps
                </Button>
              </form>
            </Card>
            <Card>
              <Droplets className="text-sky-700" />
              <div className="mt-3 grid grid-cols-4 gap-2">
                {Array.from(
                  { length: data.settings.waterGoalGlasses },
                  (_, index) => (
                    <Droplets
                      key={index}
                      size={22}
                      className={
                        index < data.waterGlasses
                          ? "text-sky-600 fill-sky-200"
                          : "text-stone-300"
                      }
                    />
                  ),
                )}
              </div>
              <p className="my-3 font-bold">
                {data.waterGlasses} of {data.settings.waterGoalGlasses} glasses
              </p>
              <Button
                disabled={busy}
                onClick={() => void run(() => api.addWaterGlass())}
              >
                +1 glass
              </Button>
              <div className="mt-4 flex h-20 items-end justify-center overflow-hidden rounded-xl bg-mint-wash">
                <Sprout
                  aria-label="Hydration plant"
                  size={
                    36 +
                    35 *
                      Math.min(
                        1,
                        data.waterGlasses / data.settings.waterGoalGlasses,
                      )
                  }
                  className="text-protein motion-safe:transition-all motion-safe:duration-700"
                />
              </div>
            </Card>
          </div>
          <Link
            to="/festival"
            className="min-h-11 py-2 font-bold text-mango-deep"
          >
            Edit steps and water goals
          </Link>
        </>
      ) : (
        <p role="status">Loading your insights…</p>
      )}
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
    </main>
  );
}

export function FestivalPage() {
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
          ? "Sehri reminder: make time for food and water before your fast."
          : hour >= 18 && hour < 20
            ? "Iftar reminder: take time for food and water after your fast."
            : "Ramadan reminders are on (local 4–6 am and 6–8 pm; check your local fasting times).",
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
      setNotice("Settings saved. Generate a new plan to apply changes.");
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="app-page">
      <Back title="Festival and fasting modes" />
      {settings && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="block font-bold">
            Festival mode
            <select
              className="mt-1 min-h-11 w-full rounded-xl border border-border bg-white px-3"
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
              <option value="">Off</option>
              {FestivalModeSchema.options.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            {(["festivalStart", "festivalEnd"] as const).map((key) => (
              <label key={key} className="font-bold">
                {key === "festivalStart" ? "Start date" : "End date"}
                <input
                  type="date"
                  className="mt-1 min-h-11 w-full rounded-xl border border-border bg-white px-2"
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
              <strong>Food lists · needs review</strong>
              <p className="mt-2">
                Allowed: {FESTIVAL_RULES[settings.festivalMode].allowed}
              </p>
              <p className="mt-2">
                Avoided: {FESTIVAL_RULES[settings.festivalMode].avoided}
              </p>
              <p className="mt-2 text-sm text-muted">
                Traditions vary. Check ingredients and local fasting times.
                Fasting never lowers your calorie allowance.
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
            Optional Ramadan reminders while the app is open
          </label>
          {reminder && <p role="status">{reminder}</p>}
          <label className="block font-bold">
            Daily steps goal
            <input
              type="number"
              min="1000"
              max="50000"
              className="mt-1 min-h-11 w-full rounded-xl border border-border bg-white px-3"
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
            Daily water goal (glasses)
            <input
              type="number"
              min="1"
              max="20"
              className="mt-1 min-h-11 w-full rounded-xl border border-border bg-white px-3"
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
            Save settings
          </Button>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
    </main>
  );
}
