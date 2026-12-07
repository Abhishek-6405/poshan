import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale } from "../../i18n/index.ts";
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
import { api } from "../../lib/api.ts";
import { useWorld } from "../../lib/world.ts";
import { Button, Card, ProgressBar } from "../../components/ui.tsx";
import type {
  FamilyHighScores,
  WorldState,
} from "@poshan/shared";

export function CoinChip({ balance }: { balance: number }) {
  useLocale();
  return (
    <span
      aria-label={t("{{value1}} coins", { value1: balance })}
      className="flex min-h-11 items-center gap-1 rounded-full bg-surface px-3 font-bold shadow-ledge"
    >
      <Coins size={20} className="text-coin-label" />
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
  run: (action: () => Promise<WorldState>, message: string) => Promise<void>;
}) {
  useLocale();
  if (!world) return error ? <p role="alert">{errorMessage(error)}</p> : null;
  return (
    <section className="rounded-[24px] bg-mint-wash p-4">
      <header className="mb-3 flex items-center justify-between">
        <h2 className="font-heading text-xl font-bold text-quest-label">
          {t("Daily quests")}
        </h2>
        <CoinChip balance={world.balance} />
      </header>
      <div className="flex flex-col gap-4">
        {world.quests.map((quest) => (
          <div key={quest.id}>
            <div className="flex justify-between gap-2">
              <h3 className="font-heading text-lg font-bold">
                {t(quest.title)}
              </h3>
              <span className="text-sm font-semibold text-protein">
                {quest.completed ? t("Complete") : `+${quest.xp} XP`}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="flex-1">
                <ProgressBar
                  value={quest.progress}
                  max={quest.target}
                  color="var(--color-preview-trend)"
                  label={t(quest.title)}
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
              {quest.coins} {t(" coins · ")}
              {quest.xp} {t(" XP")}
            </p>
            {quest.metric === "WATER" && !quest.completed && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(() => api.logWater(250), t("One glass logged."))
                }
              >
                <span className="flex items-center gap-2">
                  <Droplets size={18} />
                  {t("Log a glass · 250 ml")}
                </span>
              </Button>
            )}
          </div>
        ))}
      </div>
      {error && <p role="alert">{errorMessage(error)}</p>}
    </section>
  );
}

export function KhelHubPage() {
  useLocale();
  const { world, error } = useWorld();
  const [familyScores, setFamilyScores] = useState<FamilyHighScores["scores"]>(
    [],
  );
  const [familyScoresError, setFamilyScoresError] = useState("");
  useEffect(() => {
    let active = true;
    api
      .getFamilyHighScores()
      .then((result) => {
        if (active) setFamilyScores(result.scores);
      })
      .catch((reason: unknown) => {
        if (active)
          setFamilyScoresError(
            reason instanceof Error
              ? reason.message
              : t("Could not load family scores."),
          );
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <main className="app-page">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-[32px] font-extrabold">{t("Khel")}</h1>
          <p className="text-sm text-muted">
            {t("Quick games that make you food-smart")}
          </p>
        </div>
        <CoinChip balance={world?.balance ?? 0} />
      </header>
      <Card className="!bg-inverse text-cream">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-mango px-3 py-1 text-sm font-bold text-ink">
            {t("DAILY PUZZLE #")}
            {world?.puzzle.ordinal ?? "—"}
          </span>
          <span className="text-sm text-inverse-accent">
            {t("Resets at midnight")}
          </span>
        </div>
        <h2 className="my-4 text-2xl font-bold">
          {t(world?.puzzle.question ?? "Loading today’s puzzle…")}
        </h2>
        <Link
          className="button block min-h-12 rounded-full bg-mango py-3 text-center font-heading text-lg font-bold text-ink"
          to="/khel/puzzle"
        >
          {world?.puzzle.played
            ? t("View today’s result")
            : t("Play today’s puzzle · up to 15 coins")}
        </Link>
      </Card>
      <div className="grid grid-cols-2 gap-3">
        {[
          {
            to: "/khel/thali",
            title: t("Thali Challenge"),
            description: t("Build a balanced plate in 60 seconds"),
            reward: t("Up to 30 coins"),
            Icon: Utensils,
            color: "bg-mango-wash",
          },
          {
            to: "/khel/which",
            title: t("Which has more?"),
            description: t("Guess the higher calorie or protein dish"),
            reward: t("10 coins per correct round"),
            Icon: Gamepad2,
            color: "bg-mint-wash",
          },
          {
            to: "/khel/cards",
            title: t("Swap Cards"),
            description: t("Collect thoughtful food swaps"),
            reward: t("{{value1}} collected", {
              value1: world?.swapCards.length ?? 0,
            }),
            Icon: Sparkles,
            color: "bg-tint-pink-100",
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
            <strong className="text-sm">{t(reward)}</strong>
          </Link>
        ))}
        <div className="rounded-[24px] bg-tint-sky-100 p-4">
          <ScanSearch size={40} />
          <h2 className="mt-2 text-xl font-bold">{t("Label Detective")}</h2>
          <p className="text-sm">{t("Soon")}</p>
        </div>
      </div>
      <Card>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold">{t("Family high scores")}</h2>
          <span className="text-sm text-muted">
            {t("This week · scores only")}
          </span>
        </div>
        {familyScores.length ? (
          <ol className="mt-3 space-y-2">
            {familyScores.map((entry, index) => (
              <li
                key={`${entry.groupName}-${entry.memberName}-${entry.gameName}-${index}`}
                className="flex justify-between gap-3 font-semibold"
              >
                <span>
                  {index + 1}. {entry.memberName} · {t(entry.gameName)}
                </span>
                <span>{entry.score}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-muted">
            {t("Join a Parivaar to see your family’s game scores.")}
          </p>
        )}
        {familyScoresError && (
          <p role="alert" className="mt-2 text-sm text-label-red-700">
            {errorMessage(familyScoresError)}
          </p>
        )}
      </Card>
      <p className="text-sm text-muted">
        {t(
          "Up to 5 games a day earn coins, so Khel stays a quick break and never a time sink. ",
        )}
        {world?.gamesRewarded ?? 0} {t(" / 5 used today.")}
      </p>
      {error && <p role="alert">{errorMessage(error)}</p>}
    </main>
  );
}

export function SwapCardsPage() {
  useLocale();
  const { world, error } = useWorld();
  return (
    <main className="app-page">
      <Link to="/khel" className="icon-button" aria-label={t("Back to Khel")}>
        <ArrowLeft size={22} />
      </Link>
      <h1 className="text-3xl font-extrabold">{t("Swap Cards")}</h1>
      {world?.swapCards.length ? (
        world.swapCards.map((card) => (
          <Card key={card.id}>
            <Leaf className="text-mint" size={32} />
            <h2 className="my-2 text-xl font-bold">{t(card.title)}</h2>
            <p>{t(card.description)}</p>
          </Card>
        ))
      ) : (
        <Card>
          {t(
            "Enjoy a game to discover a swap card. Both foods can belong on your plate.",
          )}
        </Card>
      )}
      {error && <p role="alert">{errorMessage(error)}</p>}
    </main>
  );
}
