import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Check,
  Circle,
  LoaderCircle,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import type { PhotoScanStatus } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import { Button } from "../../components/ui.tsx";
import { useAuthStore } from "../../lib/api.ts";
import { errorMessage, t, useLocale } from "../../i18n/index.ts";

const MESSAGES = [
  "Looking at your plate...",
  "Spotting the rotis...",
  "Counting the pav...",
  "Almost there...",
];
const FACTS = [
  "Dal and rice bring a pulse and a grain together.",
  "Poha is made from flattened rice.",
  "A katori can be a different size in every home.",
  "Ragi is also called nachni.",
];
const STEPS = [
  "Photo ready",
  "Finding dishes",
  "Matching with food database",
  "Calculating nutrition",
];
const STAGE_INDEX: Record<PhotoScanStatus, number> = {
  queued: 1,
  finding_dishes: 1,
  matching_foods: 2,
  calculating: 3,
  done: 4,
  failed: 1,
};

export function PhotoScanExperience({
  photo,
  status,
  error,
  onCancel,
  onSearch,
  onRetry,
  immersive = false,
}: {
  photo: string | null;
  status: PhotoScanStatus;
  error: string;
  onCancel: () => void;
  onSearch: () => void;
  onRetry: () => void;
  immersive?: boolean;
}) {
  useLocale();
  const reduceMotion = useReducedMotion();
  const buddy = useAuthStore((state) => state.me?.companion);
  const [started] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [fact] = useState(
    () => FACTS[Math.floor(Math.random() * FACTS.length)],
  );
  const failed = status === "failed";
  const finished = status === "done";
  useEffect(() => {
    if (failed || finished) return;
    const clock = window.setInterval(
      () => setElapsed(Date.now() - started),
      500,
    );
    return () => window.clearInterval(clock);
  }, [started, failed, finished]);
  const stage = STAGE_INDEX[status];
  const base = [0, 18, 65, 88, 100][stage];
  const ceiling = [5, 89, 92, 95, 100][stage];
  const progress = finished
    ? 100
    : Math.min(
        ceiling,
        base + (ceiling - base) * (1 - Math.exp(-elapsed / 70000)),
      );
  return (
    <section
      aria-label={t("Meal photo scan")}
      className={
        immersive
          ? "snaplog-immersive-scan space-y-4"
          : `space-y-4 ${!failed && !finished ? "pb-20" : ""}`
      }
    >
      <div className="relative aspect-4/3 overflow-hidden rounded-2xl bg-mango-wash">
        {photo && (
          <img
            src={photo}
            alt={t("Your meal photo")}
            className="size-full object-contain"
          />
        )}
        {!failed && !finished && !reduceMotion && (
          <>
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 h-16 bg-linear-to-b from-transparent via-camera-foreground/30 to-transparent"
              animate={{ top: ["-20%", "100%"] }}
              transition={{ duration: 3.8, repeat: Infinity, ease: "linear" }}
            />
            <motion.div
              data-testid="photo-scan-line"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 h-0.5 bg-mint shadow-[0_0_12px_var(--color-scan-glow)]"
              animate={{ top: ["8%", "92%", "8%"] }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            />
          </>
        )}
        <div className="absolute bottom-2 right-3 rounded-full bg-surface/95 p-1 shadow-sm">
          <BuddyAvatar
            type={buddy?.buddyType}
            name={buddy?.buddyName}
            mood={failed ? "sleepy" : finished ? "proud" : "happy"}
            size={76}
          />
          {!failed && (
            <Search
              aria-hidden="true"
              size={32}
              strokeWidth={2.5}
              className="absolute -bottom-1 right-0 text-ink"
            />
          )}
        </div>
      </div>
      <div className="flex items-center gap-3" role="status" aria-live="polite">
        {!failed && !finished && (
          <LoaderCircle
            aria-hidden="true"
            className="shrink-0 animate-spin text-protein"
            size={24}
          />
        )}
        <p className="font-heading text-xl font-bold leading-snug">
          {failed
            ? t("Sorry, I could not finish this scan.")
            : finished
              ? t("Your plate is ready!")
              : t(MESSAGES[Math.floor(elapsed / 4000) % MESSAGES.length])}
        </p>
      </div>
      {failed ? (
        <>
          <p role="alert" className="text-sm text-label-red-800">
            {errorMessage(error)}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={onRetry}>
              <RotateCcw size={18} /> {t("Try again")}
            </Button>
            <Button variant="outline" onClick={onSearch}>
              <Search size={18} /> {t("Search instead")}
            </Button>
          </div>
        </>
      ) : (
        <>
          <ol aria-label={t("Scanning steps")} className="space-y-2">
            {STEPS.map((label, index) => (
              <li
                key={label}
                className="flex min-h-7 items-center gap-3 text-sm font-semibold"
                aria-current={index === stage && !finished ? "step" : undefined}
              >
                {index < stage ? (
                  <Check
                    size={20}
                    className="shrink-0 text-protein"
                    aria-label={t("Complete")}
                  />
                ) : index === stage ? (
                  <LoaderCircle
                    size={20}
                    className="shrink-0 text-mango-deep"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    size={20}
                    className="shrink-0 text-muted"
                    aria-hidden="true"
                  />
                )}
                <span>{t(label)}</span>
              </li>
            ))}
          </ol>
          <div
            role="progressbar"
            aria-label={t("Scan progress")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            className="h-2 overflow-hidden rounded-full bg-mint-wash"
          >
            <motion.div
              className="h-full rounded-full bg-mint"
              animate={{ width: `${progress}%` }}
              transition={{ duration: reduceMotion ? 0 : 1, ease: "easeOut" }}
            />
          </div>
          {!finished && (
            <p className="text-sm text-muted">
              <strong>{t("A little food fact")}</strong>
              <br />
              {t(fact)}
            </p>
          )}
          {!finished && (
            <div
              className={
                immersive
                  ? "snaplog-scan-actions"
                  : "fixed inset-x-5 bottom-25 z-40 mx-auto grid max-w-97.5 grid-cols-2 gap-2 rounded-2xl bg-cream/95 p-2 shadow-sm"
              }
            >
              <Button variant="outline" onClick={onSearch}>
                <Search size={18} /> {t("Search instead")}
              </Button>
              <Button variant="outline" onClick={onCancel}>
                <X size={18} /> {t("Cancel")}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
