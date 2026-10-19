import { t, useLocale } from "../i18n/index.ts";
import { useAuthStore } from "../lib/api.ts";
import type { BuddySettings } from "@poshan/shared";
import { BuddyAvatar, type BuddyMood } from "./BuddyAvatar.tsx";
export function Companion({
  message,
  mood = "happy",
  size = 84,
  buddy: selectedBuddy,
}: {
  message?: string;
  mood?: BuddyMood | "excited" | "thinking";
  size?: number;
  buddy?: BuddySettings;
}) {
  useLocale();
  const savedBuddy = useAuthStore((state) => state.me?.companion);
  const buddy = selectedBuddy ?? savedBuddy;
  return (
    <div className="flex items-center gap-3">
      <BuddyAvatar
        type={buddy?.buddyType}
        name={buddy?.buddyName}
        mood={
          mood === "excited"
            ? "celebrating"
            : mood === "thinking"
              ? "happy"
              : mood
        }
        size={size}
      />
      {message && (
        <p className="font-semibold leading-snug" aria-live="polite">
          {t(message)}
        </p>
      )}
    </div>
  );
}
