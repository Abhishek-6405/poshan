import { t, useLocale } from "../../i18n/index.ts";
import { useEffect, useState } from "react";
import type { DashboardToday } from "@poshan/shared";
import { api } from "../../lib/api.ts";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { Card, ProgressBar } from "../../components/ui.tsx";
import { StreakWeek } from "../../components/StreakWeek.tsx";
import { BadgeRow } from "../../components/BadgeRow.tsx";
export function BuddyPage() {
  useLocale();
  const [data, setData] = useState<DashboardToday | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .getDashboard()
      .then(setData)
      .catch((err: unknown) =>
        setError(
          err instanceof Error ? err.message : t("Could not load buddy"),
        ),
      );
  }, []);
  if (!data)
    return (
      <main className="app-page">{error || t("Loading your buddy…")}</main>
    );
  const buddy = data.companion;
  return (
    <main className="app-page">
      <h1 className="text-3xl font-bold">{buddy.buddyName}</h1>
      <div className="flex flex-col items-center gap-2">
        <BuddyAvatar
          type={buddy.buddyType}
          name={buddy.buddyName}
          mood={buddy.mood}
          crown
          size={160}
        />
        <h2 className="text-2xl font-bold">
          {t("Stage ")}
          {buddy.stage}
        </h2>
        <p className="text-muted">{t("Consistency beats perfection.")}</p>
      </div>
      <Card>
        <p className="mb-2 flex justify-between">
          <strong>{t(buddy.stageName)}</strong>
          <span>
            {buddy.xp} / {buddy.nextStageXp ?? buddy.xp} {t(" XP")}
          </span>
        </p>
        <ProgressBar
          value={buddy.xp - buddy.stageMinXp}
          max={(buddy.nextStageXp ?? buddy.xp) - buddy.stageMinXp}
          label={t("Buddy XP")}
        />
      </Card>
      <Card>
        <StreakWeek streak={data.streak} />
      </Card>
      <BadgeRow
        proteinHit={data.habits.proteinHit}
        breakfast={data.habits.mealTypesLogged.includes("BREAKFAST")}
      />
    </main>
  );
}
