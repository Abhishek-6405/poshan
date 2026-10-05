import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Clock, Share2, Utensils, X } from "lucide-react";
import type { GameAnswer, GameFood, GameKind, GameView } from "@poshan/shared";
import { api } from "../../lib/api.ts";
import { useWorld } from "../../lib/world.ts";
import { Button, Card, ProgressBar } from "../../components/ui.tsx";
import { CoinChip } from "./WorldPages.tsx";
import { FoodArt } from "./WorldArt.tsx";

const categories = ["Grains", "Protein", "Vegetables", "Extras"] as const;
function categoryOf(food: GameFood) {
  if (food.vegetable) return "Vegetables";
  if (
    /rice|roti|paratha|bhakri|thepla|poha|upma|idli|dosa|khichdi/i.test(
      food.name,
    )
  )
    return "Grains";
  if (
    /dal|rajma|chole|paneer|curd|milk|egg|chicken|fish|sprouts/i.test(food.name)
  )
    return "Protein";
  return "Extras";
}

export function GamesPage({ kind }: { kind: GameKind }) {
  const { world, refresh } = useWorld();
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
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  async function start() {
    setBusy(true);
    setError("");
    setItems({});
    try {
      setGame(await api.startGame(kind));
      setNow(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the game");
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
      if (result.completed) await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save your answer",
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
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load the next round",
      );
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!game?.share) return;
    try {
      await navigator.clipboard.writeText(game.share);
      setShared(true);
    } catch {
      setError("Clipboard is unavailable. Your anonymous result is below.");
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
      ? "Which has more?"
      : kind === "THALI"
        ? "Thali Challenge"
        : "Daily Puzzle";
  const active = game && !game.completed;
  return (
    <main className="app-page">
      <header className="flex items-center justify-between gap-2">
        <Link className="icon-button" to="/khel" aria-label="Back to Khel">
          <ArrowLeft size={22} />
        </Link>
        <h1 className="flex-1 text-center text-2xl font-bold">{title}</h1>
        <CoinChip balance={world?.balance ?? 0} />
      </header>
      {!game && (
        <>
          <Card>
            <div className="flex justify-center">
              <Utensils size={64} className="text-mint" />
            </div>
            <h2 className="my-4 text-2xl font-bold">
              {kind === "THALI"
                ? "Build a balanced lunch thali"
                : kind === "WHICH_MORE"
                  ? "Ten little food comparisons"
                  : (world?.puzzle.question ?? "A little food fact")}
            </h2>
            <p className="mb-4">
              {kind === "THALI"
                ? "60 seconds. Pick at least three foods, including vegetables, and enough grains, protein and fat."
                : kind === "WHICH_MORE"
                  ? "Compare the portions shown. Nutrients are about-values, and both foods can belong on your plate."
                  : "One shared puzzle per local day. Your result stays anonymous when shared."}
            </p>
            <Button disabled={busy} onClick={() => void start()}>
              {busy
                ? "Opening…"
                : kind === "THALI"
                  ? "Start 60-second challenge"
                  : kind === "WHICH_MORE"
                    ? "Play 10 rounds"
                    : world?.puzzle.played
                      ? "View today’s result"
                      : "Start today’s puzzle"}
            </Button>
          </Card>
          <p className="text-sm text-muted">
            Only your first five completed games each day can earn coins.
          </p>
        </>
      )}
      {game && kind === "WHICH_MORE" && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full bg-mango-wash px-3 py-1 text-sm font-semibold">
              Round {game.round + 1} / 10
            </span>
            <span className="text-sm text-muted">{game.score} correct</span>
          </div>
          <h2 className="text-center text-2xl font-bold">{game.question}</h2>
          <div className="grid grid-cols-2 gap-3">
            {game.foods.map((food, index) => (
              <button
                key={food.id}
                disabled={busy || !!game.feedback || game.completed}
                aria-label={`Choose ${food.name}`}
                className="!rounded-[24px] bg-white p-3 shadow-ledge disabled:cursor-default"
                onClick={() =>
                  void answer({ round: game.round, choice: index })
                }
              >
                <div className="flex justify-center">
                  <FoodArt food={food} />
                </div>
                <h3 className="mt-3 text-lg font-bold">{food.name}</h3>
                <p className="mt-1 text-sm text-muted">
                  {food.unit} · about {Math.round(food.grams)} g
                </p>
                {food.unverified && (
                  <span className="text-xs text-muted">
                    Estimate · unverified food
                  </span>
                )}
                {game.feedback && (
                  <p className="mt-2 font-bold text-protein">
                    About {Math.round(food.calories ?? 0)} kcal ·{" "}
                    {Math.round(food.protein ?? 0)} g protein
                  </p>
                )}
              </button>
            ))}
          </div>
          {!game.feedback && !game.completed && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void answer({ round: game.round, choice: 2 })}
            >
              About the same
            </Button>
          )}
          {game.feedback && (
            <Card className="!bg-mint-wash">
              <p className="font-semibold text-protein">{game.feedback}</p>
            </Card>
          )}
          {game.feedback && !game.completed && (
            <Button disabled={busy} onClick={() => void next()}>
              Next round
            </Button>
          )}
        </>
      )}
      {game && kind === "PUZZLE" && (
        <>
          <span className="self-start rounded-full bg-mango-wash px-3 py-1 font-semibold">
            Puzzle #{world?.puzzle.ordinal}
          </span>
          <h2 className="text-2xl font-bold">{game.question}</h2>
          <div className="flex flex-col gap-3">
            {game.choices.map((choice, index) => (
              <button
                className="min-h-12 bg-white p-4 text-left font-semibold shadow-ledge disabled:cursor-default"
                disabled={busy || game.completed}
                key={choice}
                onClick={() => void answer({ choice: index })}
              >
                {choice}
              </button>
            ))}
          </div>
          {game.feedback && (
            <Card className="!bg-mint-wash">{game.feedback}</Card>
          )}
          {game.share && (
            <>
              <pre className="whitespace-pre-wrap rounded-[20px] bg-white p-4 font-body text-base">
                {game.share}
              </pre>
              <Button variant="outline" onClick={() => void share()}>
                <span className="flex items-center justify-center gap-2">
                  <Share2 size={18} />
                  {shared ? "Copied" : "Share anonymous result"}
                </span>
              </Button>
            </>
          )}
        </>
      )}
      {game && kind === "THALI" && game.mission && (
        <>
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">Build a balanced lunch thali</h2>
            <span className="flex items-center gap-1 rounded-full bg-white px-3 py-1 font-bold">
              <Clock size={18} />
              {seconds}s
            </span>
          </div>
          <div className="thali-game-board">
            <svg
              viewBox="0 0 350 195"
              className="w-full"
              role="img"
              aria-label={`Your thali: ${selections.length ? selections.map((food) => food.name).join(", ") : "empty plate"}`}
            >
              <ellipse
                cx="175"
                cy="110"
                rx="150"
                ry="78"
                fill="#E4DED4"
                stroke="#C7BFB3"
                strokeWidth="5"
              />
              <ellipse cx="175" cy="104" rx="138" ry="68" fill="#F6F1E8" />
              {selections.map((food, index) => (
                <g
                  key={food.id}
                  transform={`translate(${58 + (index % 4) * 65} ${70 + Math.floor(index / 4) * 45})`}
                >
                  <ellipse
                    rx="27"
                    ry="18"
                    fill={
                      food.vegetable
                        ? "#B6D667"
                        : /rice|milk|curd|roti/i.test(food.name)
                          ? "#E6CBA0"
                          : "#F6CE62"
                    }
                  />
                  <text textAnchor="middle" y="5" fontSize="12" fill="#2A1B0D">
                    {index + 1}
                  </text>
                </g>
              ))}
            </svg>
            <p className="text-center text-sm text-muted">
              Enough food, a protein source and vegetables
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-[16px] bg-mango-wash p-3">
              <strong>About {Math.round(totals.calories)} kcal</strong>
              <p>
                Goal {game.mission.minCalories}–{game.mission.maxCalories} kcal
              </p>
              <ProgressBar
                value={totals.calories}
                max={game.mission.maxCalories}
                color="#E8841F"
                label="Thali energy"
              />
            </div>
            <div className="rounded-[16px] bg-mint-wash p-3">
              <strong>About {Math.round(totals.protein)} g protein</strong>
              <p>Goal at least {game.mission.proteinMin} g</p>
              <ProgressBar
                value={totals.protein}
                max={game.mission.proteinMin}
                color="#1F7A6B"
                label="Thali protein"
              />
            </div>
          </div>
          <p className="text-sm text-muted">
            At least 3 foods including vegetables, {game.mission.carbsMin} g
            carbs and {game.mission.fatMin} g fat. All food values are
            estimates.
          </p>
          {selections.map((food, index) => (
            <div
              className="flex items-center gap-2 rounded-[16px] bg-white p-3"
              key={food.id}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-mango-wash font-bold">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 text-sm font-semibold">
                {food.name}
              </span>
              <label className="text-sm">
                <span className="sr-only">Portions of {food.name}</span>
                <input
                  aria-label={`Portions of ${food.name}`}
                  type="number"
                  min="0.5"
                  max="3"
                  step="0.5"
                  disabled={!active || busy}
                  value={items[food.id]}
                  className="w-16 rounded-lg border border-border px-2"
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
                  title={`Remove ${food.name}`}
                  aria-label={`Remove ${food.name}`}
                  onClick={() => {
                    const updated = { ...items };
                    delete updated[food.id];
                    setItems(updated);
                  }}
                >
                  <X size={18} />
                </button>
              )}
            </div>
          ))}
          {active && (
            <>
              <h3 className="text-xl font-bold">Choose your foods</h3>
              <div
                role="tablist"
                aria-label="Food groups"
                className="grid grid-cols-4 gap-1 rounded-full bg-white p-1"
              >
                {categories.map((value) => (
                  <button
                    key={value}
                    role="tab"
                    aria-selected={category === value}
                    className={`px-1 text-sm font-semibold ${category === value ? "bg-mango text-ink" : "text-muted"}`}
                    onClick={() => setCategory(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {game.foods
                  .filter((food) => categoryOf(food) === category)
                  .map((food) => (
                    <button
                      key={food.id}
                      disabled={
                        busy || !!items[food.id] || selections.length >= 8
                      }
                      aria-label={`Add ${food.name}`}
                      className="!rounded-[16px] bg-white p-2 text-sm shadow-ledge disabled:opacity-50"
                      onClick={() => setItems({ ...items, [food.id]: 1 })}
                    >
                      <div className="flex justify-center [&_svg]:h-14 [&_svg]:w-16">
                        <FoodArt food={food} />
                      </div>
                      <strong>{food.name}</strong>
                      <p>{food.unit}</p>
                      <span className="text-xs text-muted">
                        About {Math.round(food.calories ?? 0)} kcal
                      </span>
                    </button>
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
                  Serve my thali
                </span>
              </Button>
            </>
          )}
          {game.feedback && (
            <Card className="!bg-mint-wash">{game.feedback}</Card>
          )}
        </>
      )}
      {game?.completed && (
        <Card className="!bg-mango-wash">
          <h2 className="text-2xl font-bold">
            {kind === "WHICH_MORE"
              ? `${game.score} / 10 food-smart guesses`
              : kind === "THALI"
                ? "Thali served"
                : "Today’s puzzle is complete"}
          </h2>
          <p className="my-2 font-semibold">
            {game.coins} coins earned
            {game.coins === 0 ? " · a little practice still counts" : ""}
          </p>
          {world?.swapCards.length ? (
            <Link
              className="block min-h-11 py-2 font-semibold text-mango-deep"
              to="/khel/cards"
            >
              Your swap-card collection · {world.swapCards.length}
            </Link>
          ) : null}
          <Link className="block min-h-11 py-2 font-bold" to="/khel">
            Back to Khel
          </Link>
          {kind !== "PUZZLE" && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void start()}
            >
              Play again
            </Button>
          )}
        </Card>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </main>
  );
}
