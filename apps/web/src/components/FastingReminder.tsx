import { t, useLocale } from "../i18n/index.ts";
import { useEffect, useState } from "react";
import {
  activeFestival,
  localDateOf,
  type LifestyleSettings,
} from "@poshan/shared";
import { api, useAuthStore } from "../lib/api.ts";
export function FastingReminder() {
  useLocale();
  const me = useAuthStore((state) => state.me);
  const [settings, setSettings] = useState<LifestyleSettings | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!me?.onboardingCompleted) return;
    let active = true;
    const load = () => {
      api
        .planningSettings()
        .then((value) => {
          if (active) setSettings(value);
        })
        .catch(() => {});
    };
    load();
    const interval = window.setInterval(() => setNow(new Date()), 60000);
    window.addEventListener("planning-settings-changed", load);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("planning-settings-changed", load);
    };
  }, [me?.user.id, me?.onboardingCompleted]);
  const timezone = me?.profile?.timezone ?? "Asia/Kolkata";
  if (
    !settings?.fastingReminders ||
    activeFestival(settings, localDateOf(now, timezone)) !== "RAMADAN"
  )
    return null;
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: timezone,
    }).format(now),
  );
  const text =
    hour >= 4 && hour < 6
      ? t(
          "Sehri reminder: make time for food and water. Check your local fasting times.",
        )
      : hour >= 18 && hour < 20
        ? t(
            "Iftar reminder: make time for food and water. Check your local fasting times.",
          )
        : "";
  return text ? (
    <aside
      role="status"
      className="mx-auto max-w-lg bg-mint-wash px-4 py-3 text-sm font-semibold text-protein"
    >
      {text}
    </aside>
  ) : null;
}
