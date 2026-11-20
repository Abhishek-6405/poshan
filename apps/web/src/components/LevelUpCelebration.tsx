import { t, useLocale } from "../i18n/index.ts";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCelebrationStore } from "../lib/rewards.ts";
import { BuddyAvatar } from "./BuddyAvatar.tsx";
import { Button, Card, ProgressBar } from "./ui.tsx";
import { StreakWeek } from "./StreakWeek.tsx";
import { BadgeRow } from "./BadgeRow.tsx";

/** Celebration for the user's current buddy and saved consistency rewards. */
export function LevelUpCelebration() {
  useLocale();
  const levelUp = useCelebrationStore((s) => s.levelUp);
  const dismiss = useCelebrationStore((s) => s.dismiss);
  const reduceMotion = useReducedMotion();

  return (
    <AnimatePresence>
      {levelUp ? (
        <motion.div
          key="level-up"
          className="fixed inset-0 z-50 flex items-center justify-center bg-backdrop px-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={dismiss}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="level-up-title"
            className="relative flex max-h-[94svh] w-full max-w-[390px] flex-col items-center gap-4 overflow-y-auto rounded-[28px] bg-celebration-wash p-5 text-center shadow-xl"
            initial={reduceMotion ? false : { scale: 0.8, y: 20 }}
            animate={reduceMotion ? {} : { scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              animate={reduceMotion ? {} : { rotate: [0, -8, 8, -4, 0] }}
              transition={{ duration: 0.9, delay: 0.2 }}
            >
              <BuddyAvatar
                type={levelUp.companion.buddyType}
                name={levelUp.companion.buddyName}
                mood="celebrating"
                crown
                size={160}
              />
            </motion.div>
            <h2
              id="level-up-title"
              className="text-2xl font-semibold text-label-stone-900"
            >
              {levelUp.companion.buddyName} {t(" is now")}{" "}
              {t(
                levelUp.companion.stageName
                  .replace(levelUp.companion.buddyName, "")
                  .trim(),
              )}
              !
            </h2>
            <p className="text-label-stone-700">
              {levelUp.companion.buddyName} {t(" is now")}{" "}
              <strong>
                {t("Stage ")}
                {levelUp.companion.stage}
              </strong>
              {t("! Consistency beats perfection.")}
            </p>
            <span className="rounded-full bg-inverse px-4 py-1 font-heading font-bold text-inverse-accent">
              {t("LEVEL UP")}
            </span>
            {!reduceMotion && (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                {Array.from({ length: 12 }, (_, index) => (
                  <motion.span
                    key={index}
                    className="absolute h-2 w-3 rounded-sm"
                    style={{
                      left: `${5 + index * 8}%`,
                      background: ["#2F8F6F", "#C4476F", "#E8841F", "#E3B230"][
                        index % 4
                      ],
                    }}
                    initial={{ y: -20, rotate: index * 25 }}
                    animate={{
                      y: 220 + index * 9,
                      rotate: 180 + index * 25,
                      opacity: 0,
                    }}
                    transition={{ duration: 1.8, delay: index * 0.06 }}
                  />
                ))}
              </div>
            )}
            <Card className="w-full text-left">
              <div className="mb-2 flex justify-between">
                <strong>
                  {t("Stage ")}
                  {levelUp.companion.stage}
                </strong>
                <span>
                  {levelUp.companion.xp} /{" "}
                  {levelUp.companion.nextStageXp ?? levelUp.companion.xp}{" "}
                  {t(" XP")}
                </span>
              </div>
              <ProgressBar
                value={levelUp.companion.xp - levelUp.companion.stageMinXp}
                max={
                  (levelUp.companion.nextStageXp ?? levelUp.companion.xp) -
                  levelUp.companion.stageMinXp
                }
                label={t("Buddy XP")}
              />
            </Card>
            <Card className="w-full text-left">
              <StreakWeek streak={levelUp.streak} />
            </Card>
            <BadgeRow
              proteinHit={levelUp.kinds.includes("PROTEIN_TARGET")}
              breakfast={levelUp.kinds.includes("ALL_MAIN_MEALS")}
            />
            <Button
              variant="dark"
              className="w-full"
              onClick={dismiss}
              autoFocus
            >
              {t("Keep going")}
            </Button>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
