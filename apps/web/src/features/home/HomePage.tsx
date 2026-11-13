import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale, locale } from "../../i18n/index.ts";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Camera,
  Droplets,
  Flame,
  ScanBarcode,
  Search,
  TextCursorInput,
  TrendingUp,
} from "lucide-react";
import type { DashboardToday, WorldState } from "@poshan/shared";
import { localDateOf } from "@poshan/shared";
import { api, useAuthStore } from "../../lib/api.ts";
import { useWorld } from "../../lib/world.ts";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { Card, ProgressBar } from "../../components/ui.tsx";
import { Thali } from "../../components/Thali.tsx";

export function HomePage() {
  useLocale();
  const me = useAuthStore((state) => state.me);
  const {
    world: homeWorld,
    error: worldError,
    busy: worldBusy,
    run: runWorldAction,
  } = useWorld();
  const [dash, setDash] = useState<DashboardToday | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api
      .getDashboard()
      .then((data) => {
        if (active) setDash(data);
      })
      .catch((err: unknown) => {
        if (active)
          setError(
            err instanceof Error ? err.message : t("Could not load your day"),
          );
      });
    const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      active = false;
      window.clearInterval(clock);
    };
  }, []);
  const buddy = dash?.companion ?? me?.companion;
  const buddyName = buddy?.buddyName ?? t("your buddy");
  const mood = dash?.companion.mood ?? "happy";
  const localToday = localDateOf(
    new Date(now),
    me?.profile?.timezone ?? "Asia/Kolkata",
  );
  const localDate = new Date(`${localToday}T12:00:00.000Z`);
  return (
    <main className="app-page">
      <header className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-muted">
            {new Date().toLocaleDateString(locale(), {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: me?.profile?.timezone ?? "Asia/Kolkata",
            })}
          </p>
          <h1 className="text-[28px] font-extrabold">
            {t("Namaste, ")}
            {me?.user.displayName?.split(" ")[0] ?? t("friend")}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/profile"
            className="flex min-h-11 items-center gap-1 rounded-full bg-mango-wash px-3 text-sm font-bold"
            aria-label={t("Your streak")}
          >
            <Flame size={18} />
            {dash?.streak.current ?? 0} {t(" days")}
          </Link>
          <Link
            to="/profile"
            aria-label={t("Profile")}
            className="flex size-11 items-center justify-center rounded-full bg-inverse font-heading font-bold text-cream"
          >
            {me?.user.displayName?.[0] ?? "P"}
          </Link>
        </div>
      </header>
      {localDate.getUTCDay() === 1 && (
        <Link
          to="/story/week"
          className="rounded-[20px] bg-mango-wash px-4 py-3 font-heading text-lg font-bold"
        >
          {t("Your week is ready ")}
          <ArrowRight size={18} className="inline" />
        </Link>
      )}
      {localDate.getUTCDate() === 1 && (
        <Link
          to="/story/month"
          className="rounded-[20px] bg-mint-wash px-4 py-3 font-heading text-lg font-bold"
        >
          {t("Your month is ready ")}
          <ArrowRight size={18} className="inline" />
        </Link>
      )}
      {dash?.care && (
        <Card className="!bg-tint-sky-50" role="note">
          {t(dash.care.message)}
        </Card>
      )}
      <Link
        to="/buddy"
        aria-label={t("Visit {{value1}}'s home", { value1: buddyName })}
        className="card flex items-center gap-3 !p-3 text-left transition hover:-translate-y-px"
      >
        <BuddyAvatar
          type={buddy?.buddyType}
          name={buddy?.buddyName}
          mood={mood}
          size={44}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">
            {t("Visit {{value1}}'s home", { value1: buddyName })}
          </p>
          <p className="text-sm text-muted">
            {buddy?.buddyName} {t(" · Stage ")}
            {buddy?.stage ?? 1}
          </p>
        </div>
        <ArrowRight
          size={18}
          aria-hidden="true"
          className="shrink-0 text-mango-deep"
        />
      </Link>
      {homeWorld?.adventure &&
        !homeWorld.adventure.collected &&
        (() => {
          const ready =
            homeWorld.adventure.ready ||
            now >= Date.parse(homeWorld.adventure.returnsAt);
          const minutes = Math.max(
            0,
            Math.ceil(
              (Date.parse(homeWorld.adventure.returnsAt) - now) / 60_000,
            ),
          );
          const status = ready
            ? t("A postcard is waiting!")
            : t(
                "{{value1}} is exploring {{value2}} · back in {{value3}}h {{value4}}m",
                {
                  value1: buddyName,
                  value2: homeWorld.adventure.place,
                  value3: Math.floor(minutes / 60),
                  value4: minutes % 60,
                },
              );
          return (
            <Link
              to="/buddy"
              aria-label={t(status)}
              className="rounded-[18px] bg-mint-wash px-4 py-3 text-sm font-semibold text-protein"
            >
              {t(status)}
            </Link>
          );
        })()}
      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">{t("Today's thali")}</h2>
          <Link
            className="flex min-h-11 items-center text-mango-deep font-semibold"
            to="/today"
          >
            {t("Details")}
          </Link>
        </div>
        {dash ? (
          <Thali day={dash.day} />
        ) : (
          <p role="status">{error || t("Loading your thali…")}</p>
        )}
      </Card>
      <section>
        <h2 className="mb-3 text-xl font-bold">{t("Log a meal")}</h2>
        <div className="grid grid-cols-4 gap-2">
          {[
            {
              label: t("Search"),
              Icon: Search,
              to: "/foods",
              wash: "bg-mango-wash",
            },
            {
              label: t("Scan"),
              Icon: ScanBarcode,
              to: "/foods?tab=scan",
              wash: "bg-mint-wash",
            },
            {
              label: t("Type"),
              Icon: TextCursorInput,
              to: "/today#type",
              wash: "bg-tint-pink-100",
            },
            {
              label: t("Photo"),
              Icon: Camera,
              to: "/photo",
              wash: "bg-tint-sky-100",
            },
          ].map(({ label, Icon, to, wash }) => (
            <Link
              key={label}
              to={to}
              className="card flex flex-col items-center gap-2 !rounded-[20px] !p-2 text-sm font-semibold"
            >
              <span
                className={`flex size-11 items-center justify-center rounded-full ${wash}`}
              >
                <Icon size={22} />
              </span>
              {label}
            </Link>
          ))}
        </div>
      </section>
      <CompactQuests
        world={homeWorld}
        error={errorMessage(worldError)}
        busy={worldBusy}
        run={runWorldAction}
      />
      <Card>
        <h2 className="text-sm font-bold text-muted">{t("This week")}</h2>
        {dash?.weekly ? (
          <>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <p className="text-sm font-semibold text-muted">
                  {t("Target")}
                </p>
                <p className="font-heading text-[32px] font-extrabold leading-tight">
                  {dash.weekly.target.caloriesKcal.toLocaleString(locale())}
                  <span className="text-base font-bold text-muted">
                    {t(" kcal")}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-muted">
                  {t("Estimated burn")}
                </p>
                <p className="font-heading text-[32px] font-extrabold leading-tight">
                  {dash.weekly.estimate.blendedTdee.toLocaleString(locale())}
                  <span className="text-base font-bold text-muted">
                    {" "}
                    {t("kcal/day")}
                  </span>
                </p>
              </div>
            </div>
            <details className="mt-3">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-mango-deep">
                {t("How is this calculated?")}
              </summary>
              <p className="mt-1 text-sm leading-snug text-muted">
                {t(dash.weekly.estimate.explanation)}
              </p>
            </details>
          </>
        ) : (
          <p className="mt-1 text-sm leading-snug text-muted">
            {t("Your weekly plan updates from your logs and trend weight.")}
          </p>
        )}
      </Card>
      <div className="grid grid-cols-2 gap-3">
        <Link to="/meal-plan" className="card !p-4">
          <span className="flex size-10 items-center justify-center rounded-full bg-mango-wash">
            <CalendarDays size={20} className="text-mango-deep" aria-hidden="true" />
          </span>
          <p className="mt-2 font-bold leading-tight">
            {t("Weekly meal plan")}
          </p>
          <p className="mt-0.5 text-sm text-muted">{t("Your week of thalis")}</p>
        </Link>
        <Link to="/insights" className="card !p-4">
          <span className="flex size-10 items-center justify-center rounded-full bg-mint-wash">
            <Droplets size={20} className="text-protein" aria-hidden="true" />
          </span>
          <p className="mt-2 font-bold leading-tight">{t("Beyond calories")}</p>
          <p className="mt-0.5 text-sm text-muted">
            {t("Vitamins, steps and water")}
          </p>
        </Link>
        <Link to="/recipes" className="card !p-4">
          <span className="flex size-10 items-center justify-center rounded-full bg-tint-pink-100">
            <BookOpen size={20} className="text-fat" aria-hidden="true" />
          </span>
          <p className="mt-2 font-bold leading-tight">{t("My recipes")}</p>
          <p className="mt-0.5 text-sm text-muted">{t("Cook and log again")}</p>
        </Link>
        <Link to="/progress" className="card !p-4">
          <span className="flex size-10 items-center justify-center rounded-full bg-tint-sky-100">
            <TrendingUp size={20} className="text-mint" aria-hidden="true" />
          </span>
          <p className="mt-2 font-bold leading-tight">{t("Progress")}</p>
          <p className="mt-0.5 text-sm text-muted">
            {dash?.trend.length
              ? t("Trend {{value1}} kg", {
                  value1: dash.trend[dash.trend.length - 1].trendKg,
                })
              : t("Add a weigh-in")}
          </p>
        </Link>
      </div>
    </main>
  );
}

function CompactQuests({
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
  const done = world.quests.filter((quest) => quest.completed).length;
  const xpLeft = world.quests
    .filter((quest) => !quest.completed)
    .reduce((sum, quest) => sum + quest.xp, 0);
  return (
    <Card>
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{t("Daily quests")}</h2>
        <span className="shrink-0 text-sm font-bold text-protein">
          {t("{{value1}} of {{value2}} quests · +{{value3}} XP", {
            value1: done,
            value2: world.quests.length,
            value3: xpLeft,
          })}
        </span>
      </header>
      <div className="mt-3 flex flex-col gap-4">
        {world.quests.map((quest) => (
          <div key={quest.id} className="py-0.5">
            <div className="flex justify-between gap-2 text-sm">
              <span className="min-w-0 truncate font-semibold">
                {t(quest.title)}
              </span>
              <span className="shrink-0 font-bold text-muted">
                {quest.completed
                  ? t("Complete")
                  : `${quest.progress} / ${quest.target}${
                      quest.metric === "WATER"
                        ? " ml"
                        : quest.metric === "PROTEIN"
                          ? " g"
                          : ""
                    }`}
              </span>
            </div>
            <div className="mt-1.5">
              <ProgressBar
                value={quest.progress}
                max={quest.target}
                color="var(--color-preview-trend)"
                label={t(quest.title)}
              />
            </div>
            {quest.metric === "WATER" && !quest.completed && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(() => api.logWater(250), t("One glass logged."))
                }
                className="mt-2 flex min-h-11 items-center gap-1.5 rounded-full border-2 border-control-border bg-control px-3 text-sm font-bold disabled:opacity-50"
              >
                <Droplets size={16} aria-hidden="true" />
                {t("Log a glass · 250 ml")}
              </button>
            )}
          </div>
        ))}
      </div>
      {error && <p role="alert">{errorMessage(error)}</p>}
    </Card>
  );
}
