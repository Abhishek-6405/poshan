import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Coins,
  Droplets,
  Gamepad2,
  Leaf,
  ScanSearch,
  Sparkles,
  Utensils,
} from "lucide-react";
import { api, useAuthStore } from "../../lib/api.ts";
import { useWorld } from "../../lib/world.ts";
import { Button, Card, ProgressBar } from "../../components/ui.tsx";
import { BuddyRoom, ItemArt } from "./WorldArt.tsx";
import { StreakWeek } from "../../components/StreakWeek.tsx";
import { BadgeRow } from "../../components/BadgeRow.tsx";
import type { DashboardToday, FamilyHighScores, WorldState } from "@poshan/shared";

export function CoinChip({ balance }: { balance: number }) {
  return (
    <span
      aria-label={`${balance} coins`}
      className="flex min-h-11 items-center gap-1 rounded-full bg-white px-3 font-bold shadow-ledge"
    >
      <Coins size={20} className="text-[#8A6512]" />
      {balance}
    </span>
  );
}

export function DailyQuestsCard({
  world,
  error,
  busy,
  run,
}: {
  world: WorldState | null;
  error: string;
  busy: boolean;
  run: (
    action: () => Promise<WorldState>,
    message: string,
  ) => Promise<void>;
}) {
  if (!world) return error ? <p role="alert">{error}</p> : null;
  return (
    <section className="rounded-[24px] bg-mint-wash p-4">
      <header className="mb-3 flex items-center justify-between">
        <h2 className="font-heading text-xl font-bold text-[#1E6B52]">
          Daily quests
        </h2>
        <CoinChip balance={world.balance} />
      </header>
      <div className="flex flex-col gap-4">
        {world.quests.map((quest) => (
          <div key={quest.id}>
            <div className="flex justify-between gap-2">
              <h3 className="font-heading text-lg font-bold">{quest.title}</h3>
              <span className="text-sm font-semibold text-protein">
                {quest.completed ? "Complete" : `+${quest.xp} XP`}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex-1">
                <ProgressBar
                  value={quest.progress}
                  max={quest.target}
                  color="#2F8F6F"
                  label={quest.title}
                />
              </div>
              <span className="text-sm font-bold">
                {quest.progress} / {quest.target}
                {quest.metric === "WATER"
                  ? " ml"
                  : quest.metric === "PROTEIN"
                    ? " g"
                    : ""}
              </span>
            </div>
            <p className="mt-1 text-sm text-protein">
              {quest.coins} coins · {quest.xp} XP
            </p>
            {quest.metric === "WATER" && !quest.completed && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(() => api.logWater(250), "One glass logged.")
                }
              >
                <span className="flex items-center gap-2">
                  <Droplets size={18} />
                  Log a glass · 250 ml
                </span>
              </Button>
            )}
          </div>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function BuddyHomePage() {
  const { world, error, busy, run } = useWorld();
  const me = useAuthStore((state) => state.me);
  const [dash, setDash] = useState<DashboardToday | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    api
      .getDashboard()
      .then(setDash)
      .catch(() => {});
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const buddy = dash?.companion ?? me?.companion;
  if (!world)
    return (
      <main className="app-page">{error || "Opening your buddy’s home…"}</main>
    );
  const adventure = world.adventure;
  const minutes = adventure
    ? Math.max(0, Math.ceil((Date.parse(adventure.returnsAt) - now) / 60000))
    : 0;
  const outfit = world.shop.find(
    (item) => item.slot === "outfit" && item.equipped,
  );
  return (
    <main className="app-page">
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm text-muted">Stage {buddy?.stage ?? 1}</p>
          <h1 className="text-[28px] font-extrabold">
            {buddy?.buddyName}'s home
          </h1>
        </div>
        <CoinChip balance={world.balance} />
      </header>
      <section className="overflow-hidden rounded-[28px] bg-white shadow-ledge">
        <BuddyRoom items={world.shop} />
        <div className="flex items-center justify-between px-4 py-3">
          <p>Wearing: {outfit?.name ?? "Natural fruit style"}</p>
          <a
            href="#shop"
            className="min-h-11 py-2 font-semibold text-mango-deep"
          >
            Decorate
          </a>
        </div>
      </section>
      <Card className="!bg-mint-wash">
        <h2 className="text-sm font-bold text-protein">
          {adventure && !adventure.collected
            ? "On an adventure"
            : "A little adventure"}
        </h2>
        {adventure && !adventure.collected ? (
          <>
            <h3 className="mt-2 text-xl font-bold">
              {buddy?.buddyName} is exploring {adventure.place}
            </h3>
            <p className="my-2 font-semibold text-protein">
              {minutes
                ? `Back in ${Math.floor(minutes / 60)}h ${minutes % 60}m`
                : "Your postcard is ready"}
            </p>
            <ProgressBar
              value={Math.max(0, now - Date.parse(adventure.startedAt))}
              max={
                Date.parse(adventure.returnsAt) -
                Date.parse(adventure.startedAt)
              }
              color="#2F8F6F"
              label="Adventure progress"
            />
            <p className="mt-2 text-sm text-protein">
              Log a meal to send a snack for the trip and bring them home
              sooner.
            </p>
            {minutes === 0 && (
              <Button
                disabled={busy}
                onClick={() =>
                  void run(
                    () => api.collectAdventure(adventure.id),
                    "A postcard has arrived!",
                  )
                }
              >
                Read postcard
              </Button>
            )}
          </>
        ) : (
          <>
            <p className="my-2">
              A three-hour trip to a little corner of India.
            </p>
            <Button
              disabled={busy || !world.adventureAvailable}
              onClick={() =>
                void run(
                  () => api.startAdventure(),
                  "Your buddy is off exploring!",
                )
              }
            >
              {world.adventureAvailable
                ? "Start today’s adventure"
                : "Your buddy explored today"}
            </Button>
          </>
        )}
      </Card>
      {world.postcards.map((postcard) => (
        <Card key={postcard.id}>
          <h2 className="text-sm font-bold text-muted">
            Postcard from {postcard.place}
          </h2>
          <p className="my-2 font-semibold">“{postcard.fact}”</p>
          {postcard.needsReview && (
            <span className="text-xs text-muted">
              General food fact · needs review
            </span>
          )}
          {postcard.recipeId && (
            <Link
              className="block min-h-11 py-2 font-semibold text-mango-deep"
              to={`/recipes/${postcard.recipeId}`}
            >
              Recipe unlocked: {postcard.recipeName}
            </Link>
          )}
        </Card>
      ))}
      <section id="shop">
        <h2 className="mb-3 text-xl font-bold">Buddy shop</h2>
        <div className="grid grid-cols-3 gap-2">
          {world.shop.map((item) => (
            <div
              key={item.id}
              className="rounded-[20px] bg-white p-3 shadow-ledge"
            >
              <div className="flex justify-center">
                <ItemArt item={item} />
              </div>
              <h3 className="mt-1 text-center text-base font-bold">
                {item.name}
              </h3>
              <p className="mb-2 text-center text-sm text-[#8A6512]">
                {item.owned ? "Owned" : `${item.price} coins`}
              </p>
              <button
                aria-label={
                  item.owned
                    ? `${item.equipped ? "Remove" : "Place"} ${item.name}`
                    : `Buy ${item.name}`
                }
                className={`min-h-11 w-full px-1 text-sm font-bold ${item.equipped ? "bg-ink text-cream" : "bg-mango-wash text-ink"} disabled:opacity-50`}
                disabled={busy || (!item.owned && world.balance < item.price)}
                onClick={() =>
                  void run(
                    () =>
                      item.owned
                        ? api.equipWorldItem(item.id, !item.equipped)
                        : api.buyWorldItem(item.id),
                    item.owned ? "Room updated." : `${item.name} is yours!`,
                  )
                }
              >
                {item.owned
                  ? item.equipped
                    ? "Remove"
                    : item.slot === "outfit"
                      ? "Wear"
                      : "Place"
                  : "Buy"}
              </button>
            </div>
          ))}
        </div>
      </section>
      <p className="text-sm text-muted">
        Earn coins by logging meals, finishing quests and playing Khel games.
        Coins can never be bought with money.
      </p>
      {dash && (
        <Card>
          <p className="mb-2 flex justify-between gap-2">
            <strong>{dash.companion.stageName}</strong>
            <span>
              {dash.companion.xp} /{" "}
              {dash.companion.nextStageXp ?? dash.companion.xp} XP
            </span>
          </p>
          <ProgressBar
            value={dash.companion.xp - dash.companion.stageMinXp}
            max={
              (dash.companion.nextStageXp ?? dash.companion.xp) -
              dash.companion.stageMinXp
            }
            label="Buddy XP"
          />
        </Card>
      )}
      {dash && (
        <Card>
          <StreakWeek streak={dash.streak} />
        </Card>
      )}
      {dash && (
        <BadgeRow
          proteinHit={dash.habits.proteinHit}
          breakfast={dash.habits.mealTypesLogged.includes("BREAKFAST")}
        />
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </main>
  );
}

export function KhelHubPage() {
  const { world, error } = useWorld();
  const [familyScores, setFamilyScores] = useState<FamilyHighScores["scores"]>([]);
  const [familyScoresError, setFamilyScoresError] = useState("");
  useEffect(() => {
    let active = true;
    api.getFamilyHighScores().then((result) => {
      if (active) setFamilyScores(result.scores);
    }).catch((reason: unknown) => {
      if (active) setFamilyScoresError(reason instanceof Error ? reason.message : "Could not load family scores.");
    });
    return () => { active = false; };
  }, []);
  return (
    <main className="app-page">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-[32px] font-extrabold">Khel</h1>
          <p className="text-sm text-muted">
            Quick games that make you food-smart
          </p>
        </div>
        <CoinChip balance={world?.balance ?? 0} />
      </header>
      <Card className="!bg-ink text-cream">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-mango px-3 py-1 text-sm font-bold text-ink">
            DAILY PUZZLE #{world?.puzzle.ordinal ?? "—"}
          </span>
          <span className="text-sm text-mango-wash">Resets at midnight</span>
        </div>
        <h2 className="my-4 text-2xl font-bold">
          {world?.puzzle.question ?? "Loading today’s puzzle…"}
        </h2>
        <Link
          className="button block min-h-12 rounded-full bg-mango py-3 text-center font-heading text-lg font-bold text-ink"
          to="/khel/puzzle"
        >
          {world?.puzzle.played
            ? "View today’s result"
            : "Play today’s puzzle · up to 15 coins"}
        </Link>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        {[
          {
            to: "/khel/thali",
            title: "Thali Challenge",
            description: "Build a balanced plate in 60 seconds",
            reward: "Up to 30 coins",
            Icon: Utensils,
            color: "bg-mango-wash",
          },
          {
            to: "/khel/which",
            title: "Which has more?",
            description: "Guess the higher calorie or protein dish",
            reward: "10 coins per correct round",
            Icon: Gamepad2,
            color: "bg-mint-wash",
          },
          {
            to: "/khel/cards",
            title: "Swap Cards",
            description: "Collect thoughtful food swaps",
            reward: `${world?.swapCards.length ?? 0} collected`,
            Icon: Sparkles,
            color: "bg-pink-100",
          },
        ].map(({ to, title, description, reward, Icon, color }) => (
          <Link
            key={to}
            to={to}
            className={`flex flex-col gap-2 rounded-[24px] p-4 ${color}`}
          >
            <Icon size={40} strokeWidth={1.6} />
            <h2 className="text-xl font-bold">{title}</h2>
            <p className="text-sm">{description}</p>
            <strong className="text-sm">{reward}</strong>
          </Link>
        ))}
        <div className="rounded-[24px] bg-sky-100 p-4">
          <ScanSearch size={40} />
          <h2 className="mt-2 text-xl font-bold">Label Detective</h2>
          <p className="text-sm">Soon</p>
        </div>
      </div>
      <Card>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold">Family high scores</h2>
          <span className="text-sm text-muted">This week · scores only</span>
        </div>
        {familyScores.length ? (
          <ol className="mt-3 space-y-2">
            {familyScores.map((entry, index) => (
              <li key={`${entry.groupName}-${entry.memberName}-${entry.gameName}-${index}`} className="flex justify-between gap-3 font-semibold">
                <span>{index + 1}. {entry.memberName} · {entry.gameName}</span>
                <span>{entry.score}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-muted">
            Join a Parivaar to see your family’s game scores.
          </p>
        )}
        {familyScoresError && <p role="alert" className="mt-2 text-sm text-red-700">{familyScoresError}</p>}
      </Card>
      <p className="text-sm text-muted">
        Up to 5 games a day earn coins, so Khel stays a quick break and never a
        time sink. {world?.gamesRewarded ?? 0} / 5 used today.
      </p>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}

export function SwapCardsPage() {
  const { world, error } = useWorld();
  return (
    <main className="app-page">
      <Link to="/khel" className="icon-button" aria-label="Back to Khel">
        <ArrowLeft size={22} />
      </Link>
      <h1 className="text-3xl font-extrabold">Swap Cards</h1>
      {world?.swapCards.length ? (
        world.swapCards.map((card) => (
          <Card key={card.id}>
            <Leaf className="text-mint" size={32} />
            <h2 className="my-2 text-xl font-bold">{card.title}</h2>
            <p>{card.description}</p>
          </Card>
        ))
      ) : (
        <Card>
          Enjoy a game to discover a swap card. Both foods can belong on your
          plate.
        </Card>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
