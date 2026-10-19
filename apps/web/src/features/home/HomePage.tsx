import { errorMessage } from "../../i18n/index.ts";
import { t, useLocale, locale } from "../../i18n/index.ts";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Camera,
  Flame,
  ScanBarcode,
  Search,
  TextCursorInput,
} from "lucide-react";
import type { DashboardToday } from "@poshan/shared";
import { localDateOf } from "@poshan/shared";
import { api, useAuthStore } from "../../lib/api.ts";
import { useWorld } from "../../lib/world.ts";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { Card, Button } from "../../components/ui.tsx";
import { Thali } from "../../components/Thali.tsx";
import { DailyQuestsCard } from "../world/WorldPages.tsx";
const TrendPreview = lazy(() => import("./TrendPreview.tsx"));

export function HomePage() {
  useLocale();
  const me = useAuthStore((state) => state.me);
  const clearSession = useAuthStore((state) => state.clearSession);
  const navigate = useNavigate();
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
  async function logout() {
    try {
      await api.logout();
    } finally {
      clearSession();
      navigate("/login", { replace: true });
    }
  }
  const buddy = dash?.companion ?? me?.companion;
  const buddyName = buddy?.buddyName ?? t("your buddy");
  const mood = dash?.companion.mood ?? "happy";
  const proteinPercent = dash?.day.targets?.proteinG
    ? dash.day.totals.proteinG / dash.day.targets.proteinG
    : 0;
  const message =
    mood === "sleepy"
      ? t("A fresh day, a fresh thali. Let’s make it a good one.")
      : mood === "proud"
        ? t("You’re building lovely habits. Consistency beats perfection.")
        : proteinPercent >= 0.4 && proteinPercent < 0.6
          ? t("Dal-icious day! You are almost halfway to your protein goal.")
          : t("Every meal is a little check-in. Lovely to see you here!");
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
            className="flex size-11 items-center justify-center rounded-full bg-ink font-heading font-bold text-cream"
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
      <Link
        to="/buddy"
        aria-label={t("Visit {{value1}}'s home", { value1: buddyName })}
        className="card flex items-center gap-3 !p-3 text-left transition hover:-translate-y-px"
      >
        <BuddyAvatar
          type={buddy?.buddyType}
          name={buddy?.buddyName}
          mood={mood}
          size={76}
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug">{message}</p>
          <p className="mt-1 text-sm text-muted">
            {buddy?.buddyName} {t(" · Stage ")}
            {buddy?.stage ?? 1}
          </p>
          <span className="mt-1 flex items-center gap-1 text-sm font-bold text-mango-deep">
            {t("Visit {{value1}}'s home", { value1: buddyName })}
            <ArrowRight size={16} aria-hidden="true" />
          </span>
        </div>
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
      {dash?.care && (
        <Card className="!bg-sky-50" role="note">
          {t(dash.care.message)}
        </Card>
      )}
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
              wash: "bg-pink-100",
            },
            {
              label: t("Photo"),
              Icon: Camera,
              to: "/photo",
              wash: "bg-sky-100",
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
      <DailyQuestsCard
        world={homeWorld}
        error={errorMessage(worldError)}
        busy={worldBusy}
        run={runWorldAction}
      />
      <div className="flex flex-wrap gap-4">
        <Link
          to="/meal-plan"
          className="min-h-11 py-2 font-bold text-mango-deep"
        >
          {t("Weekly meal plan")}
        </Link>
        <Link to="/insights" className="min-h-11 py-2 font-bold text-protein">
          {t("Vitamins, steps and water")}
        </Link>
      </div>
      <Card>
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <h2 className="text-sm font-bold text-muted">{t("This week")}</h2>
            <p className="mt-1 leading-snug">
              {t(
                dash?.weekly?.estimate.explanation ??
                  "Your weekly plan updates from your logs and trend weight.",
              )}
            </p>
          </div>
          <Link
            to="/progress"
            aria-label={t("Weight trend, open Progress")}
            className="block h-16 w-24 shrink-0"
          >
            {dash?.trend.length ? (
              <Suspense
                fallback={
                  <span className="text-sm text-mint">{t("Progress")}</span>
                }
              >
                <TrendPreview data={dash.trend} />
              </Suspense>
            ) : (
              <span className="text-sm text-mint">{t("Progress")}</span>
            )}
          </Link>
        </div>
      </Card>
      <div className="flex justify-between">
        <Link
          className="min-h-11 py-2 text-mango-deep font-semibold"
          to="/recipes"
        >
          {t("My recipes")}
        </Link>
        <Button variant="outline" onClick={() => void logout()}>
          {t("Log out")}
        </Button>
      </div>
    </main>
  );
}
