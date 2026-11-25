import { foodName, errorMessage } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Share2,
  Utensils,
  X,
  Wheat,
  Bean,
  Carrot,
  Plus,
  Volume2,
  VolumeX,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import {
  THALI_THEMES,
  THALI_THEME_LABELS,
  comparisonWinner,
  type ThaliTheme,
  type GameAnswer,
  type GameFood,
  type GameKind,
  type GameView,
} from "@poshan/shared";
import { api } from "../../lib/api.ts";
import { useWorld } from "../../lib/world.ts";
import { Button, Card } from "../../components/ui.tsx";
import { CoinChip } from "./WorldPages.tsx";
import { FoodIcon } from "../../components/FoodIcon.tsx";
import {
  SteelThali,
  Countdown,
  TargetMeter,
  Checklist,
  GameBuddy,
  GameResult,
  Celebration,
} from "./KhelExperience.tsx";
import { gameCategory, thaliSlot } from "./khel-layout.ts";
import { cardState } from "./which-card-state.ts";
import {
  gameFeedback,
  readGameSoundPreference,
  saveGameSoundPreference,
} from "./game-feedback.ts";
import { FoodDataBadge } from "../foods/FoodBits.tsx";
import { unitLabel } from "../../lib/labels.ts";

function servingLabel(value: string) {
  const parts = /^(\d+(?:\.\d+)?)\s+(.+)$/.exec(value);
  return parts ? `${parts[1]} ${unitLabel(parts[2])}` : t(value);
}

const categories = ["Grains", "Protein", "Vegetables", "Extras"] as const;
const categoryIcons = {
  Grains: Wheat,
  Protein: Bean,
  Vegetables: Carrot,
  Extras: Plus,
};

export function GamesPage({ kind }: { kind: GameKind }) {
  useLocale();
  const { world, refresh } = useWorld();
  const reduced = useReducedMotion();
  const [theme, setTheme] = useState<ThaliTheme>("CLASSIC");
  const [bests, setBests] = useState<Partial<Record<ThaliTheme, number>>>({});
  const [sound, setSound] = useState(readGameSoundPreference);
  const [roundCorrect, setRoundCorrect] = useState<boolean | null>(null);
  const [pickedId, setPickedId] = useState<string>();
  const [reaction, setReaction] = useState("Your next tasty adventure!");
  const [mood, setMood] = useState<
    "happy" | "thinking" | "surprised" | "celebrating"
  >("happy");
  const [streak, setStreak] = useState(0);
  const [celebration, setCelebration] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const [flights, setFlights] = useState<
    Record<string, { x: number; y: number }>
  >({});
  useEffect(() => {
    if (kind === "THALI")
      void api
        .thaliBestScores()
        .then(setBests)
        .catch(() => {});
  }, [kind]);
  const [game, setGame] = useState<GameView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  const [shared, setShared] = useState(false);
  const [category, setCategory] =
    useState<(typeof categories)[number]>("Grains");
  const timedOutSession = useRef<string | null>(null);
  const submitting = useRef(false);
  useEffect(() => {
    if (!game?.endsAt || game.completed) return;
    const deadline = Date.parse(game.endsAt);
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow((previous) =>
        Math.ceil((deadline - previous) / 1000) ===
        Math.ceil((deadline - current) / 1000)
          ? previous
          : current,
      );
    }, 250);
    return () => window.clearInterval(timer);
  }, [game?.endsAt, game?.completed]);
  async function start(nextTheme = theme) {
    setBusy(true);
    setError("");
    setItems({});
    try {
      const result = await api.startGame(
        kind,
        kind === "THALI" ? nextTheme : undefined,
      );
      setGame(result);
      setTheme(result.theme ?? nextTheme);
      setBests((previous) => result.bestScores ?? previous);
      setStreak(0);
      setRoundCorrect(null);
      setPickedId(undefined);
      setCelebration("");
      setReaction("Your next tasty adventure!");
      setMood("happy");
      setNow(Date.now());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not start the game"),
      );
    } finally {
      setBusy(false);
    }
  }
  async function answer(body: GameAnswer) {
    if (!game || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api.answerGame(game.id, body);
      setGame(result);
      if (result.bestScores) setBests(result.bestScores);
      if (kind === "WHICH_MORE") {
        const correct = result.score > game.score;
        setRoundCorrect(correct);
        setPickedId(
          body.choice === undefined ? undefined : game.foods[body.choice]?.id,
        );
        const nextStreak = correct ? streak + 1 : 0;
        setStreak(nextStreak);
        setMood(correct ? "celebrating" : "thinking");
        setReaction(
          correct
            ? "A food fact worth celebrating!"
            : "Another food fact for next time!",
        );
        gameFeedback(correct ? "pop" : "tap", sound);
        setCelebration(nextStreak >= 2 ? `${game.id}-${game.round}` : "");
      }
      if (result.completed) gameFeedback("success", sound);
      if (result.completed) await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not save your answer"),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const seconds = game?.endsAt
    ? Math.max(0, Math.ceil((Date.parse(game.endsAt) - now) / 1000))
    : 60;
  const submitOnExpiry = useEffectEvent(() => {
    void answer({
      items: Object.entries(items).map(([foodId, quantity]) => ({
        foodId,
        quantity,
      })),
    });
  });
  useEffect(() => {
    if (
      kind === "THALI" &&
      game &&
      !game.completed &&
      seconds === 0 &&
      !submitting.current &&
      timedOutSession.current !== game.id
    ) {
      timedOutSession.current = game.id;
      submitOnExpiry();
    }
  }, [seconds, game, kind]);
  async function next() {
    if (!game) return;
    setBusy(true);
    try {
      setGame(await api.getGame(game.id));
      setRoundCorrect(null);
      setPickedId(undefined);
      setCelebration("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not load the next round"),
      );
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!game?.share) return;
    try {
      await navigator.clipboard.writeText(t(game.share));
      setShared(true);
    } catch {
      setError(t("Clipboard is unavailable. Your anonymous result is below."));
    }
  }
  const selections = game?.foods.filter((food) => items[food.id]) ?? [];
  const totals = selections.reduce(
    (sum, food) => ({
      calories: sum.calories + (food.calories ?? 0) * items[food.id],
      protein: sum.protein + (food.protein ?? 0) * items[food.id],
      carbs: sum.carbs + (food.carbs ?? 0) * items[food.id],
      fat: sum.fat + (food.fat ?? 0) * items[food.id],
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
  const title =
    kind === "WHICH_MORE"
      ? t("Which has more?")
      : kind === "THALI"
        ? t("Thali Challenge")
        : t("Daily Puzzle");
  const active = game && !game.completed;
  const comparisonMetric = game?.question.includes("protein")
    ? "protein"
    : "calories";
  const [leftFood, rightFood] = game?.foods ?? [];
  const leftAmount = leftFood?.[comparisonMetric];
  const rightAmount = rightFood?.[comparisonMetric];
  const winner =
    kind === "WHICH_MORE" &&
    game?.feedback &&
    leftAmount != null &&
    rightAmount != null
      ? comparisonWinner(leftAmount, rightAmount)
      : undefined;
  const correctId = winner === undefined ? undefined : game?.foods[winner]?.id;
  const comparisonFeedback =
    game?.feedback && kind === "WHICH_MORE"
      ? `${t(roundCorrect ? "Correct!" : "Nice try!")} ${game.foods.map((food) => t("{{name}}: about {{amount}} {{unit}}", { name: foodName(food), amount: Math.round(game.question.includes("protein") ? (food.protein ?? 0) : (food.calories ?? 0)), unit: game.question.includes("protein") ? t(" g protein").trim() : t("kcal") })).join("; ")}. ${t("Portions and recipes can vary. Neither food is good or bad.")}`
      : "";
  function removeFood(food: GameFood) {
    setItems((previous) => {
      const nextItems = { ...previous };
      delete nextItems[food.id];
      return nextItems;
    });
    setReaction("Room for another favourite.");
    setMood("thinking");
    gameFeedback("pop", sound);
  }
  function pickFood(food: GameFood, element: HTMLButtonElement) {
    const rectangle = boardRef.current?.getBoundingClientRect();
    const origin = element.getBoundingClientRect();
    const slot = thaliSlot(
      food,
      game?.foods.filter(
        (entry) => items[entry.id] || entry.id === food.id,
      ) ?? [food],
    );
    if (rectangle)
      setFlights((previous) => ({
        ...previous,
        [food.id]: {
          x:
            origin.left +
            origin.width / 2 -
            rectangle.left -
            (rectangle.width * parseFloat(slot.left)) / 100,
          y:
            origin.top +
            origin.height / 2 -
            rectangle.top -
            (rectangle.height * parseFloat(slot.top)) / 100,
        },
      }));
    setItems((previous) => ({
      ...previous,
      [food.id]: Math.min(3, (previous[food.id] ?? 0) + 1),
    }));
    setReaction(
      selections.length % 2
        ? "A new flavour joins the team!"
        : "Your thali is taking shape.",
    );
    setMood(selections.length % 2 ? "surprised" : "happy");
    gameFeedback("tap", sound);
  }
  return (
    <main
      className="app-page khel-play"
      data-game-active={Boolean(active && kind !== "PUZZLE")}
    >
      <header className="flex items-center justify-between gap-2 py-2">
        <Link className="icon-button" to="/khel" aria-label={t("Back to Khel")}>
          <ArrowLeft size={22} />
        </Link>
        <h1 className="flex-1 text-center text-2xl font-bold">{title}</h1>
        <span id="khel-coin-counter">
          <CoinChip balance={world?.balance ?? 0} />
        </span>
      </header>
      {kind !== "PUZZLE" && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">
            {kind === "THALI"
              ? t(THALI_THEME_LABELS[theme])
              : t("Which has more?")}
            {kind === "THALI" && bests[theme] !== undefined
              ? ` · ${t("Best score: {{score}}", { score: bests[theme] })}`
              : ""}
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label={t("Game sounds")}
            aria-pressed={sound}
            title={t("Game sounds")}
            onClick={() => {
              const enabled = !sound;
              setSound(enabled);
              saveGameSoundPreference(enabled);
            }}
          >
            {sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
          </button>
        </div>
      )}
      {!game && (
        <>
          {kind === "THALI" && (
            <div
              className="khel-theme-picker"
              role="group"
              aria-label={t("Thali theme")}
            >
              {THALI_THEMES.map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-pressed={theme === value}
                  onClick={() => setTheme(value)}
                >
                  {t(THALI_THEME_LABELS[value])}
                  <span className="block text-xs font-normal text-muted">
                    {bests[value] !== undefined
                      ? t("Best score: {{score}}", { score: bests[value] })
                      : t("New challenge")}
                  </span>
                </button>
              ))}
            </div>
          )}
          <Card>
            <div className="flex justify-center">
              <Utensils size={64} className="text-mint" />
            </div>
            <h2 className="my-4 text-2xl font-bold">
              {kind === "THALI"
                ? t("Build a balanced lunch thali")
                : kind === "WHICH_MORE"
                  ? t("Ten little food comparisons")
                  : t(world?.puzzle.question ?? "A little food fact")}
            </h2>
            <p className="mb-4">
              {kind === "THALI"
                ? t(
                    "60 seconds. Pick at least three foods, including vegetables, and enough grains, protein and fat.",
                  )
                : kind === "WHICH_MORE"
                  ? t(
                      "Compare the portions shown. Nutrients are about-values, and both foods can belong on your plate.",
                    )
                  : t(
                      "One shared puzzle per local day. Your result stays anonymous when shared.",
                    )}
            </p>
            <Button disabled={busy} onClick={() => void start()}>
              {busy
                ? t("Opening…")
                : kind === "THALI"
                  ? t("Start 60-second challenge")
                  : kind === "WHICH_MORE"
                    ? t("Play 10 rounds")
                    : world?.puzzle.played
                      ? t("View today’s result")
                      : t("Start today’s puzzle")}
            </Button>
          </Card>
          <p className="text-sm text-muted">
            {t("Only your first five completed games each day can earn coins.")}
          </p>
        </>
      )}
      {game && kind === "WHICH_MORE" && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-mango-wash px-3 py-1 text-sm font-semibold">
              {t("Round ")}
              {game.round + 1} / 10
            </span>
            <span className="text-sm text-muted">
              {game.score} {t(" correct")}
            </span>
          </div>
          <h2 className="text-center text-2xl font-bold">{t(game.question)}</h2>
          <GameBuddy message={t(reaction)} mood={mood} />
          {celebration && (
            <div className="relative h-4">
              <Celebration burst={celebration} streak />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {game.foods.map((food, index) => {
              const { state, picked } = cardState({
                cardId: food.id,
                correctId,
                pickedId,
                answered: !!game.feedback,
              });
              const badgeId = `which-result-${index}`;
              return (
                <motion.button
                  key={food.id}
                  disabled={busy || !!game.feedback || game.completed}
                  aria-label={t("Choose {{value1}}", { value1: foodName(food) })}
                  aria-describedby={state === "idle" ? undefined : badgeId}
                  className="khel-compare-card disabled:cursor-default"
                  data-answer={state}
                  animate={
                    !reduced && game.feedback
                      ? roundCorrect
                        ? { y: [0, -5, 0], x: 0 }
                        : { x: [0, -4, 4, -2, 2, 0], y: 0 }
                      : { y: 0, x: 0 }
                  }
                  onClick={() =>
                    void answer({ round: game.round, choice: index })
                  }
                >
                  <motion.div
                    className="flex justify-center"
                    animate={
                      !reduced && game.feedback
                        ? { rotateY: [0, 90, 0], opacity: [1, 0.3, 1] }
                        : { rotateY: 0, opacity: 1 }
                    }
                    transition={{ duration: 0.4 }}
                  >
                    <FoodIcon food={food} size={104} />
                  </motion.div>
                  <h3 className="mt-3 text-lg font-bold">{foodName(food)}</h3>
                  <p className="mt-1 text-sm text-muted">
                    {servingLabel(food.unit)} {t(" · about ")}
                    {Math.round(food.grams)} {t(" g")}
                  </p>
                  <FoodDataBadge food={food} />
                  {game.feedback && (
                    <p className="mt-2 font-bold text-protein">
                      {t("About ")}
                      {Math.round(food.calories ?? 0)} {t(" kcal ·")}{" "}
                      {Math.round(food.protein ?? 0)} {t(" g protein")}
                    </p>
                  )}
                  {state !== "idle" && (
                    <span id={badgeId} className="khel-compare-badges">
                      <span>
                        {state === "incorrect" ? <X size={14} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                        {correctId == null
                          ? winner === 2 ? t("About the same") : t("No clear winner")
                          : state === "incorrect"
                            ? t("Lower")
                            : comparisonMetric === "protein"
                              ? t("Higher protein")
                              : t("Higher calories")}
                      </span>
                      {picked && <span className="khel-compare-pick">{t("Your pick")}</span>}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>
          {!game.feedback && !game.completed && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void answer({ round: game.round, choice: 2 })}
            >
              {t("About the same")}
            </Button>
          )}
          <div role="status" className={game.feedback ? undefined : "sr-only"}>
            {game.feedback && (
              <Card className="!bg-mint-wash">
                <p className="font-semibold text-protein">{comparisonFeedback}</p>
              </Card>
            )}
          </div>
          {game.feedback && !game.completed && (
            <Button disabled={busy} onClick={() => void next()}>
              {t("Next round")}
            </Button>
          )}
        </>
      )}
      {game && kind === "PUZZLE" && (
        <>
          <span className="self-start rounded-full bg-mango-wash px-3 py-1 font-semibold">
            {t("Puzzle #")}
            {world?.puzzle.ordinal}
          </span>
          <h2 className="text-2xl font-bold">{t(game.question)}</h2>
          <div className="flex flex-col gap-3">
            {game.choices.map((choice, index) => (
              <button
                className="min-h-12 bg-control p-4 text-left font-semibold shadow-ledge disabled:cursor-default"
                disabled={busy || game.completed}
                key={t(choice)}
                onClick={() => void answer({ choice: index })}
              >
                {t(choice)}
              </button>
            ))}
          </div>
          {game.feedback && (
            <Card className="!bg-mint-wash">{t(game.feedback)}</Card>
          )}
          {game.share && (
            <>
              <pre className="whitespace-pre-wrap rounded-[20px] bg-surface p-4 font-body text-base">
                {t(game.share)}
              </pre>
              <Button variant="outline" onClick={() => void share()}>
                <span className="flex items-center justify-center gap-2">
                  <Share2 size={18} />
                  {shared ? t("Copied") : t("Share anonymous result")}
                </span>
              </Button>
            </>
          )}
        </>
      )}
      {game && kind === "THALI" && game.mission && !game.completed && (
        <>
          <div className="khel-stage">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">
                {t("Build a balanced lunch thali")}
              </h2>
              <Countdown seconds={seconds} />
            </div>
            <div className="khel-stage-body">
              <SteelThali
                foods={game.foods}
                items={items}
                disabled={!active || busy}
                onRemove={removeFood}
                boardRef={boardRef}
                flights={flights}
              />
              <GameBuddy message={t(reaction)} mood={mood} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <TargetMeter
              label={t("Thali energy")}
              value={totals.calories}
              min={game.mission.minCalories}
              max={game.mission.maxCalories}
              unit={t("kcal")}
            />
            <TargetMeter
              label={t("Thali protein")}
              value={totals.protein}
              min={game.mission.proteinMin}
              max={game.mission.proteinMin * 1.5}
              unit={t("g")}
            />
          </div>
          <Checklist
            checks={[
              [t("Veggies"), selections.some((food) => food.vegetable)],
              [t("Protein"), totals.protein >= game.mission.proteinMin],
              [t("Carbs"), totals.carbs >= game.mission.carbsMin],
              [t("Healthy fat"), totals.fat >= game.mission.fatMin],
            ]}
          />
          <p className="text-sm text-muted">
            {t("At least 3 foods including vegetables, ")}
            {game.mission.carbsMin} {t(" g carbs and ")}
            {game.mission.fatMin} {t(" g fat. All food values are estimates.")}
          </p>
          {selections.map((food) => (
            <div
              className="flex items-center gap-2 rounded-[16px] bg-surface p-3"
              key={food.id}
            >
              <FoodIcon food={food} size={32} />
              <span className="min-w-0 flex-1 text-sm font-semibold">
                {foodName(food)}
              </span>
              <label className="text-sm">
                <span className="sr-only">
                  {t("Portions of ")}
                  {foodName(food)}
                </span>
                <input
                  aria-label={t("Portions of {{value1}}", {
                    value1: foodName(food),
                  })}
                  type="number"
                  min="0.5"
                  max="3"
                  step="0.5"
                  disabled={!active || busy}
                  value={items[food.id]}
                  className="w-16 rounded-lg border border-control-border px-2"
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (value >= 0.5 && value <= 3)
                      setItems({ ...items, [food.id]: value });
                  }}
                />
              </label>
              {active && (
                <button
                  className="icon-button"
                  title={t("Remove {{value1}}", { value1: foodName(food) })}
                  aria-label={t("Remove {{value1}}", {
                    value1: foodName(food),
                  })}
                  onClick={() => removeFood(food)}
                >
                  <X size={18} />
                </button>
              )}
            </div>
          ))}
          {active && (
            <>
              <h3 className="text-xl font-bold">{t("Choose your foods")}</h3>
              <div
                role="tablist"
                aria-label={t("Food groups")}
                className="grid grid-cols-4 gap-1 rounded-full bg-surface p-1"
              >
                {categories.map((value) => {
                  const Icon = categoryIcons[value];
                  return (
                    <button
                      key={value}
                      role="tab"
                      aria-selected={category === value}
                      className={`flex min-h-11 flex-col items-center justify-center gap-1 px-1 text-xs font-semibold ${category === value ? "bg-mango text-ink" : "text-muted"}`}
                      onClick={() => setCategory(value)}
                    >
                      <Icon size={18} />
                      {t(value === "Vegetables" ? "Veggies" : value)}
                    </button>
                  );
                })}
              </div>
              <div
                className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto p-1"
                aria-label={t("Choose your foods")}
              >
                {game.foods
                  .filter((food) => gameCategory(food) === category)
                  .map((food) => (
                    <motion.button
                      key={food.id}
                      disabled={
                        busy ||
                        (items[food.id] ?? 0) >= 3 ||
                        (!items[food.id] && selections.length >= 8)
                      }
                      aria-label={t("Add {{value1}}", {
                        value1: foodName(food),
                      })}
                      className="khel-food-card disabled:opacity-50"
                      aria-pressed={Boolean(items[food.id])}
                      whileTap={reduced ? undefined : { scale: 0.96 }}
                      onClick={(event) => pickFood(food, event.currentTarget)}
                    >
                      <FoodIcon food={food} size={58} />
                      {items[food.id] > 0 && (
                        <span className="khel-count">×{items[food.id]}</span>
                      )}
                      <strong>{foodName(food)}</strong>
                      <p>{servingLabel(food.unit)}</p>
                      <span className="text-xs text-muted">
                        {t("About ")}
                        {Math.round(food.calories ?? 0)} {t(" kcal")}
                      </span>
                    </motion.button>
                  ))}
              </div>
              <Button
                disabled={busy || selections.length === 0}
                onClick={() =>
                  void answer({
                    items: Object.entries(items).map(([foodId, quantity]) => ({
                      foodId,
                      quantity,
                    })),
                  })
                }
              >
                <span className="flex items-center justify-center gap-2">
                  <Check size={18} />
                  {t("Serve my thali")}
                </span>
              </Button>
            </>
          )}
          {game.feedback && (
            <Card className="!bg-mint-wash">{t(game.feedback)}</Card>
          )}
        </>
      )}
      {game?.completed && kind !== "PUZZLE" && (
        <GameResult game={game} totals={totals} variety={selections.length} />
      )}
      {game?.completed && (
        <Card className="!bg-mango-wash">
          {kind === "PUZZLE" && (
            <>
              <h2 className="text-2xl font-bold">
                {t("Today’s puzzle is complete")}
              </h2>
              <p className="my-2 font-semibold">
                {game.coins} {t(" coins earned")}
                {game.coins === 0 ? t(" · a little practice still counts") : ""}
              </p>
            </>
          )}
          {world?.swapCards.length ? (
            <Link
              className="block min-h-11 py-2 font-semibold text-mango-deep"
              to="/khel/cards"
            >
              {t("Your swap-card collection · ")}
              {world.swapCards.length}
            </Link>
          ) : null}
          <Link className="block min-h-11 py-2 font-bold" to="/khel">
            {t("Back to Khel")}
          </Link>
          {kind !== "PUZZLE" && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void start()}
            >
              {t("Play again")}
            </Button>
          )}
          {kind === "THALI" && (
            <Button
              disabled={busy}
              onClick={() =>
                void start(
                  THALI_THEMES[
                    (THALI_THEMES.indexOf(theme) + 1) % THALI_THEMES.length
                  ],
                )
              }
            >
              {t("Next challenge")}
            </Button>
          )}
          {kind === "WHICH_MORE" && (
            <Link
              className="block min-h-11 py-2 font-semibold"
              to="/khel/thali"
            >
              {t("Next challenge")}
            </Link>
          )}
        </Card>
      )}
      {error && (
        <p role="alert" className="text-label-red-700">
          {errorMessage(error)}
        </p>
      )}
    </main>
  );
}
