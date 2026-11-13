import { errorMessage } from "../../i18n/index.ts";
import { foodName, t, useLocale } from "../../i18n/index.ts";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Share2, Sprout } from "lucide-react";
import type { FoodStory, FoodStoryPeriod } from "@poshan/shared";
import { Button, Card } from "../../components/ui.tsx";
import { api } from "../../lib/api.ts";

export function FoodStoryPage({ period }: { period: FoodStoryPeriod }) {
  useLocale();
  const [params] = useSearchParams();
  const start = params.get("start") ?? undefined;
  const [story, setStory] = useState<FoodStory | null>(null);
  const [error, setError] = useState("");
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getFoodStory(period, start)
      .then((data) => {
        if (active) setStory(data);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : t("Could not load your Food Story."),
          );
      });
    return () => {
      active = false;
    };
  }, [period, start]);

  async function shareStory() {
    if (!story) return;
    setSharing(true);
    setError("");
    try {
      const { drawStoryCard } = await import("./story-image.ts");
      const blob = await drawStoryCard(story);
      const file = new File([blob], `poshan-${period}-food-story.png`, {
        type: "image/png",
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: t("My {{value1}} Food Story", { value1: period }),
          });
          return;
        } catch (reason) {
          if (reason instanceof DOMException && reason.name === "AbortError")
            return;
        }
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : t("Could not share this story."),
      );
    } finally {
      setSharing(false);
    }
  }

  return (
    <main className="food-story-page relative min-h-svh overflow-hidden bg-story-surface px-5 pb-8 pt-5 text-story-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 top-28 size-60 rounded-full bg-story-decoration"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 -left-20 size-56 rounded-full bg-story-control"
      />
      <div className="relative mx-auto flex min-h-[calc(100svh-52px)] max-w-lg flex-col gap-5">
        <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((item) => (
            <span
              key={item}
              className={`h-1 rounded-full ${item < 2 ? "bg-story-foreground" : "bg-story-progress"}`}
            />
          ))}
        </div>
        <header className="flex items-center justify-between">
          <span className="font-heading text-lg font-bold">{t("Poshan")}</span>
          <Link
            to="/"
            aria-label={t("Close story")}
            className="flex size-11 items-center justify-center rounded-full bg-story-control text-story-control-foreground"
          >
            <ArrowLeft size={21} />
          </Link>
        </header>
        {!story ? (
          <p role="status">{error || t("Gathering your story…")}</p>
        ) : (
          <>
            <div className="flex gap-2">
              <Link
                to="/story/week"
                aria-current={period === "week" ? "page" : undefined}
                className={`rounded-full px-4 py-2 text-sm font-bold ${period === "week" ? "bg-surface text-ink" : "bg-story-control text-story-control-foreground"}`}
              >
                {t("Week")}
              </Link>
              <Link
                to="/story/month"
                aria-current={period === "month" ? "page" : undefined}
                className={`rounded-full px-4 py-2 text-sm font-bold ${period === "month" ? "bg-surface text-ink" : "bg-story-control text-story-control-foreground"}`}
              >
                {t("Month")}
              </Link>
            </div>
            <section className="space-y-1">
              <p className="text-sm font-bold uppercase text-story-highlight">
                {t("Your ")}
                {t(period)} {t(" Food Story · ")}
                {t(story.periodLabel)}
              </p>
              <p
                data-testid="food-story-different-foods"
                className="font-heading text-7xl font-extrabold leading-none"
              >
                {story.differentFoods}
              </p>
              <h1 className="font-heading text-3xl font-bold">
                {t("different foods on your plate")}
              </h1>
            </section>
            <section
              className="grid grid-cols-2 gap-3"
              aria-label={t("Story highlights")}
            >
              <Card>
                <p className="text-sm font-semibold text-muted">
                  {t("Top protein")}
                </p>
                <p className="font-heading text-xl font-extrabold">
                  {foodName({
                    name: story.topProteinFood ?? t("A varied plate"),
                    nameHi: story.topProteinFoodHi,
                    nameMr: story.topProteinFoodMr,
                  })}
                </p>
              </Card>
              <Card>
                <p className="text-sm font-semibold text-muted">
                  {t("Longest streak")}
                </p>
                <p className="font-heading text-xl font-extrabold">
                  {story.longestStreakDays} {t(" days")}
                </p>
              </Card>
              <Card>
                <p className="text-sm font-semibold text-muted">
                  {t("Favourite meal")}
                </p>
                <p className="font-heading text-xl font-extrabold">
                  {foodName({
                    name: story.favouriteMeal ?? t("A new favourite awaits"),
                    nameHi: story.favouriteMealHi,
                    nameMr: story.favouriteMealMr,
                  })}
                </p>
              </Card>
              <Card>
                <p className="text-sm font-semibold text-muted">
                  {t("Khel wins")}
                </p>
                <p className="font-heading text-xl font-extrabold">
                  {story.khelWins}
                </p>
              </Card>
            </section>
            <section className="mt-auto flex items-center gap-4 rounded-[22px] bg-inverse p-4">
              <span
                aria-hidden="true"
                className="flex size-14 items-center justify-center rounded-full bg-mango text-ink"
              >
                <Sprout size={29} />
              </span>
              <p className="font-heading text-lg font-bold">
                {story.buddyName} {t(" grew with you · ")}
                {t(story.buddyStageName)}
              </p>
            </section>
            <Button
              className="min-h-14 bg-story-share! text-ink!"
              disabled={sharing}
              onClick={() => void shareStory()}
            >
              <Share2 size={19} />{" "}
              {sharing ? t("Preparing…") : t("Share my story")}
            </Button>
          </>
        )}
        {error && (
          <p role="alert" className="relative text-sm">
            {errorMessage(error)}
          </p>
        )}
      </div>
    </main>
  );
}
