import {
  AnimatePresence,
  animate,
  motion,
  useReducedMotion,
} from "framer-motion";
import { useEffect, useId, useRef, useState } from "react";
import { Check, Coins, Sparkles, Star } from "lucide-react";
import type { GameFood, GameView } from "@poshan/shared";
import { FoodIcon } from "../../components/FoodIcon.tsx";
import { BuddyAvatar, type BuddyMood } from "../../components/BuddyAvatar.tsx";
import { useAuthStore } from "../../lib/api.ts";
import { foodName, t, useLocale } from "../../i18n/index.ts";
import "./khel.css";
import { thaliSlot } from "./khel-layout.ts";

export function SteelThali({
  foods,
  items,
  disabled,
  onRemove,
  boardRef,
  flights,
}: {
  foods: GameFood[];
  items: Record<string, number>;
  disabled: boolean;
  onRemove: (food: GameFood) => void;
  boardRef: React.RefObject<HTMLDivElement | null>;
  flights: Record<string, { x: number; y: number }>;
}) {
  useLocale();
  const reduced = useReducedMotion();
  const shine = useId();
  const selected = foods.filter((food) => items[food.id]);
  return (
    <div
      ref={boardRef}
      className="khel-thali"
      role="group"
      aria-label={t("Your steel thali")}
    >
      <svg viewBox="0 0 400 330" className="khel-steel" aria-hidden="true">
        <defs>
          <linearGradient id={shine} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#f8faf9" />
            <stop offset=".25" stopColor="#9da9a8" />
            <stop offset=".5" stopColor="#e4ebE8" />
            <stop offset=".74" stopColor="#8d999a" />
            <stop offset="1" stopColor="#dfe6e2" />
          </linearGradient>
        </defs>
        <ellipse
          cx="200"
          cy="184"
          rx="184"
          ry="136"
          fill="#2b5545"
          opacity=".14"
        />
        <ellipse
          cx="200"
          cy="166"
          rx="184"
          ry="143"
          fill={`url(#${shine})`}
          stroke="#879795"
          strokeWidth="2"
        />
        <ellipse
          cx="200"
          cy="164"
          rx="169"
          ry="129"
          fill="#cad5d2"
          stroke="#f8fbf8"
          strokeWidth="3"
        />
        <ellipse
          cx="200"
          cy="164"
          rx="154"
          ry="116"
          fill="#dce4e0"
          stroke="#aab9b4"
          strokeWidth="2"
        />
        <path
          d="M49 119c19-50 77-79 140-81M219 290c63-3 110-34 133-75"
          fill="none"
          stroke="white"
          strokeWidth="5"
          strokeLinecap="round"
          opacity=".6"
        />
        {[
          [96, 102],
          [200, 77],
          [302, 102],
          [322, 215],
          [79, 218],
        ].map(([center, top]) => (
          <g key={center}>
            <ellipse
              cx={center}
              cy={top + 4}
              rx="42"
              ry="32"
              fill="#8b9d97"
              opacity=".35"
            />
            <ellipse
              cx={center}
              cy={top}
              rx="42"
              ry="33"
              fill={`url(#${shine})`}
              stroke="#f2f7f3"
              strokeWidth="2"
            />
            <ellipse
              cx={center}
              cy={top}
              rx="34"
              ry="25"
              fill="#bccdc4"
              stroke="#8d9e98"
              strokeWidth="1.5"
            />
            <path
              d={`M${center - 27} ${top - 5}q8-18 30-17`}
              stroke="white"
              strokeWidth="2"
              fill="none"
              opacity=".6"
            />
          </g>
        ))}
      </svg>
      <AnimatePresence>
        {selected.map((food) => {
          const slot = thaliSlot(food, selected);
          const offset = flights[food.id] ?? { x: 0, y: 35 };
          return (
            <motion.div
              key={food.id}
              className="khel-plated-food"
              style={slot}
              initial={
                reduced ? { opacity: 0 } : { ...offset, scale: 0.7, opacity: 0 }
              }
              animate={{ x: 0, y: 0, scale: 1, opacity: 1 }}
              exit={
                reduced ? { opacity: 0 } : { ...offset, scale: 0.5, opacity: 0 }
              }
              transition={
                reduced
                  ? { duration: 0.12 }
                  : { type: "spring", stiffness: 250, damping: 19 }
              }
            >
              <button
                type="button"
                disabled={disabled}
                aria-label={t("Remove {{value1}}", { value1: foodName(food) })}
                title={foodName(food)}
                onClick={() => onRemove(food)}
              >
                <FoodIcon food={food} size={52} />
                {items[food.id] > 1 && (
                  <span className="khel-count">×{items[food.id]}</span>
                )}
              </button>
              {!reduced && (
                <motion.span
                  className="khel-landing-spark"
                  aria-hidden="true"
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: [0, 1.4, 1], opacity: [0, 1, 0] }}
                  transition={{ duration: 0.7, delay: 0.15 }}
                >
                  <Sparkles size={22} />
                </motion.span>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export function Countdown({ seconds }: { seconds: number }) {
  useLocale();
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={`khel-clock ${seconds <= 10 ? "khel-clock--urgent" : ""}`}
      animate={
        !reduced && seconds > 0 && seconds <= 10
          ? { scale: [1, 1.07, 1] }
          : { scale: 1 }
      }
      transition={{ duration: 0.7, repeat: seconds <= 10 ? Infinity : 0 }}
      role="timer"
      aria-label={t("{{seconds}} seconds left", { seconds })}
    >
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle
          cx="30"
          cy="30"
          r="25"
          fill="none"
          stroke="#e2e8df"
          strokeWidth="5"
        />
        <circle
          cx="30"
          cy="30"
          r="25"
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          pathLength="60"
          strokeDasharray={`${seconds} 60`}
          transform="rotate(-90 30 30)"
        />
      </svg>
      <strong>{seconds}</strong>
    </motion.div>
  );
}

export function TargetMeter({
  label,
  value,
  min,
  max,
  unit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
}) {
  const reduced = useReducedMotion();
  const scale = Math.max(max * 1.4, 1);
  const inside = value >= min && value <= max;
  const over = value > max;
  return (
    <motion.div
      className={`khel-meter ${inside ? "khel-meter--inside" : ""}`}
      animate={!reduced && over ? { x: [0, -3, 3, -2, 2, 0] } : { x: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="flex justify-between gap-2 text-sm">
        <strong>{label}</strong>
        <span>
          {Math.round(value)} {unit}
        </span>
      </div>
      <div
        className="khel-meter-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.round(scale)}
        aria-valuenow={Math.round(Math.min(value, scale))}
      >
        <span
          className="khel-sweet-spot"
          style={{
            left: `${(min / scale) * 100}%`,
            width: `${((max - min) / scale) * 100}%`,
          }}
        />
        <motion.span
          className="khel-meter-fill"
          style={{ transformOrigin: "left" }}
          animate={{ scaleX: Math.min(1, value / scale) }}
          transition={{ duration: reduced ? 0 : 0.35 }}
        />
      </div>
      <p className="mt-1 text-xs text-muted">
        {min}–{max} {unit}
      </p>
    </motion.div>
  );
}

export function Checklist({
  checks,
}: {
  checks: readonly [string, boolean][];
}) {
  const reduced = useReducedMotion();
  return (
    <div className="khel-checklist">
      {checks.map(([label, met]) => (
        <span key={label} className={met ? "khel-check--met" : ""}>
          <span className="khel-check-mark">
            <AnimatePresence>
              {met && (
                <motion.span
                  initial={reduced ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ opacity: 0 }}
                >
                  <Check size={14} />
                </motion.span>
              )}
            </AnimatePresence>
          </span>
          {label}
        </span>
      ))}
    </div>
  );
}

export function GameBuddy({
  message,
  mood = "happy",
}: {
  message: string;
  mood?: BuddyMood;
}) {
  const buddy = useAuthStore((state) => state.me?.companion);
  const reduced = useReducedMotion();
  return (
    <div className="khel-buddy">
      <BuddyAvatar
        type={buddy?.buddyType}
        name={buddy?.buddyName}
        mood={mood}
        size={68}
      />
      <AnimatePresence mode="wait">
        <motion.p
          key={message}
          aria-live="polite"
          initial={{ opacity: 0, ...(!reduced ? { y: 5 } : {}) }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          className="khel-bubble"
        >
          {message}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

function CoinFlight({ coins }: { coins: number }) {
  const reduced = useReducedMotion();
  const coin = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!coin.current) return;
    const origin = coin.current.getBoundingClientRect();
    const target = document
      .getElementById("khel-coin-counter")
      ?.getBoundingClientRect();
    const controls = animate(
      coin.current,
      reduced || !target
        ? { opacity: [0, 1, 0] }
        : {
            x: [
              0,
              target.left + target.width / 2 - origin.left - origin.width / 2,
            ],
            y: [
              0,
              target.top + target.height / 2 - origin.top - origin.height / 2,
            ],
            opacity: [0, 1, 1, 0],
            scale: [0.7, 1, 0.6],
          },
      { duration: 1.2, delay: 0.35 },
    );
    return () => controls.stop();
  }, [reduced, coins]);
  return (
    <span ref={coin} className="khel-flying-coins">
      <Coins size={24} />
      {coins > 0 ? `+${coins}` : ""}
    </span>
  );
}

export function Celebration({
  coins = 0,
  burst,
  streak = false,
}: {
  coins?: number;
  burst: string;
  streak?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <div className="khel-celebration" aria-hidden="true" key={burst}>
      {!reduced &&
        Array.from({ length: 18 }, (_, index) => (
          <motion.i
            key={index}
            style={{ background: ["#e3b230", "#1f7a6b", "#dd7392"][index % 3] }}
            initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
            animate={{
              x: (index % 2 ? 1 : -1) * (20 + index * 7),
              y: [0, -80 - index * 3, 120],
              rotate: 190 + index * 12,
              opacity: [1, 1, 0],
            }}
            transition={{ duration: 1.2, delay: index * 0.025 }}
          />
        ))}
      {(coins > 0 || streak) && <CoinFlight coins={coins} />}
    </div>
  );
}

function CountUp({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) return;
    const controls = animate(0, value, {
      duration: 0.8,
      onUpdate: (next) => setShown(Math.round(next)),
    });
    return () => controls.stop();
  }, [value, reduced]);
  return <span>{reduced ? value : shown}</span>;
}

export function GameResult({
  game,
  totals,
  variety,
}: {
  game: GameView;
  totals: { calories: number; protein: number };
  variety: number;
}) {
  useLocale();
  const reduced = useReducedMotion();
  const stars =
    game.kind === "THALI"
      ? Math.max(1, Math.ceil(game.score / 10))
      : Math.max(1, Math.ceil(game.score / 4));
  const baseQualified = game.score > 0;
  const inRange = Boolean(
    game.mission &&
    totals.calories >= game.mission.minCalories &&
    totals.calories <= game.mission.maxCalories,
  );
  const caloriesPoints = baseQualified && inRange ? 10 : 0;
  return (
    <section className="khel-result" aria-label={t("Game result")}>
      <Celebration coins={game.coins} burst={game.id} />
      <div className="khel-stars" aria-label={t("{{stars}} stars", { stars })}>
        {[0, 1, 2].map((index) => (
          <motion.span
            key={index}
            initial={
              reduced ? { opacity: 0 } : { opacity: 0, scale: 0, rotate: -15 }
            }
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{
              delay: reduced ? 0 : index * 0.18,
              type: "spring",
              stiffness: 220,
              damping: 15,
            }}
          >
            <Star
              size={38}
              fill={index < stars ? "#e3b230" : "transparent"}
              color={index < stars ? "#bf9020" : "#aab6ad"}
            />
          </motion.span>
        ))}
      </div>
      <h2 className="font-heading text-2xl font-bold">
        {game.kind === "THALI"
          ? t("Thali served")
          : t("{{value1}} / 10 food-smart guesses", { value1: game.score })}
      </h2>
      {game.kind === "THALI" && game.feedback && (
        <p className="my-3 text-sm text-protein">{t(game.feedback)}</p>
      )}
      <p className="khel-result-score">
        <CountUp value={game.score} />
        <span> / {game.kind === "THALI" ? 30 : 10}</span>
      </p>
      <p className="flex items-center justify-center gap-2 font-bold">
        <Coins size={20} />
        {game.coins} {t(" coins earned")}
      </p>
      {game.kind === "THALI" && (
        <dl className="khel-breakdown">
          <div>
            <dt>{t("Balance")}</dt>
            <dd>{game.score - caloriesPoints} / 20</dd>
          </div>
          <div>
            <dt>{t("Variety")}</dt>
            <dd>{variety} / 3</dd>
          </div>
          <div>
            <dt>{t("Calories in range")}</dt>
            <dd>{caloriesPoints} / 10</dd>
          </div>
          <div>
            <dt>{t("Time bonus")}</dt>
            <dd>0</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
