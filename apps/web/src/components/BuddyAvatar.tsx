import { t, useLocale } from "../i18n/index.ts";
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { BUDDIES, type BuddyType } from "@poshan/shared";
export type BuddyMood =
  "happy" | "proud" | "sleepy" | "celebrating" | "surprised" | "thinking";
function Mango() {
  useLocale();
  return (
    <>
      <path
        d="M62 22C92 20 112 46 110 78C108 108 86 126 58 124C30 122 12 102 12 74C12 44 34 24 62 22Z"
        fill="#F6A93B"
      />
      <path
        d="M90 36C104 50 108 72 102 94C96 110 82 120 66 123C92 110 100 76 90 36Z"
        fill="#EE8A2E"
      />
      <path d="M62 22Q62 10 69 5" stroke="#7A4B22" strokeWidth="4" />
      <path d="M66 12C78 1 97 3 102 12C91 21 76 21 66 12Z" fill="#3E9B5F" />
      <ellipse
        cx="42"
        cy="44"
        rx="10"
        ry="6"
        fill="white"
        opacity=".55"
        transform="rotate(-30 42 44)"
      />
    </>
  );
}
function Kela() {
  useLocale();
  return (
    <>
      <path
        d="M30 28C14 70 34 120 84 120C100 120 110 112 108 104C96 100 88 96 82 88C66 70 62 50 58 30C56 20 36 16 30 28Z"
        fill="#F5D547"
      />
      <path d="M34 24C32 16 38 10 46 12" stroke="#6E4A1F" strokeWidth="6" />
      <path
        d="M29 43Q22 104 84 113"
        stroke="#E6BB30"
        strokeWidth="4"
        fill="none"
      />
    </>
  );
}
function Chikoo() {
  useLocale();
  return (
    <>
      <path d="M60 30Q60 22 67 17" stroke="#4A2C17" strokeWidth="5" />
      <ellipse cx="60" cy="78" rx="48" ry="46" fill="#A0703F" />
      {[
        [84, 54],
        [30, 96],
        [92, 98],
      ].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="3" fill="#C99A68" />
      ))}
    </>
  );
}
function Amrood() {
  useLocale();
  return (
    <>
      <path
        d="M58 32C50 18 36 16 30 22C38 30 48 32 58 32ZM62 32C70 18 86 16 92 22C84 30 72 32 62 32Z"
        fill="#3E9B5F"
      />
      <circle cx="60" cy="80" r="46" fill="#A6CF5E" />
      <ellipse cx="80" cy="60" rx="12" ry="8" fill="#C4E08C" />
    </>
  );
}
function Jamun() {
  useLocale();
  return (
    <>
      <path d="M60 28Q60 16 70 12" stroke="#3E9B5F" strokeWidth="5" />
      <ellipse cx="60" cy="78" rx="40" ry="48" fill="#4E2360" />
      <ellipse cx="44" cy="54" rx="8" ry="12" fill="#7B4A8E" />
    </>
  );
}
function Nariyal() {
  useLocale();
  return (
    <>
      <circle cx="60" cy="78" r="48" fill="#7A4B2A" />
      {[50, 60, 70].map((cx) => (
        <circle
          key={cx}
          cx={cx}
          cy={cx === 60 ? 40 : 44}
          r="4"
          fill="#4A2C17"
        />
      ))}
      <path
        d="M28 60Q36 46 46 44M86 58Q80 48 72 44"
        stroke="#9A6A45"
        strokeWidth="3"
        fill="none"
      />
    </>
  );
}
function Santra() {
  useLocale();
  return (
    <>
      <path d="M62 32C70 18 86 16 92 22C84 30 72 32 62 32Z" fill="#3E9B5F" />
      <circle cx="60" cy="80" r="46" fill="#F28C28" />
      {[
        [82, 58],
        [88, 70],
        [34, 62],
      ].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="2" fill="#F7B060" />
      ))}
    </>
  );
}
function Anaar() {
  useLocale();
  return (
    <>
      <path d="M46 42L50 28L55 36L60 26L65 36L70 28L74 42Z" fill="#A52A3B" />
      <circle cx="60" cy="82" r="44" fill="#C8374A" />
      <ellipse cx="42" cy="64" rx="8" ry="10" fill="#E0596A" />
    </>
  );
}
const FRUITS: Record<BuddyType, () => ReactNode> = {
  MANGO: Mango,
  KELA: Kela,
  CHIKOO: Chikoo,
  AMROOD: Amrood,
  JAMUN: Jamun,
  NARIYAL: Nariyal,
  SANTRA: Santra,
  ANAAR: Anaar,
};
export function BuddyAvatar({
  type = "MANGO",
  name,
  mood = "happy",
  size = 84,
  crown = false,
  blink = false,
}: {
  type?: BuddyType;
  name?: string;
  mood?: BuddyMood;
  size?: number;
  crown?: boolean;
  blink?: boolean;
}) {
  useLocale();
  const Fruit = FRUITS[type];
  const face = ["CHIKOO", "JAMUN", "NARIYAL", "ANAAR"].includes(type)
    ? "#FFF7E8"
    : "#2A1B0D";
  return (
    <svg
      width={size}
      height={(size * 130) / 120}
      viewBox="0 0 120 130"
      role="img"
      aria-label={`${name ?? t(BUDDIES[type].label)}, ${t(mood)}`}
      className="shrink-0"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Fruit />
      <g transform={type === "KELA" ? "translate(-9 5)" : undefined}>
        {mood === "sleepy" ? (
          <g fill="none" stroke={face} strokeWidth="3">
            <path d="M43 74Q48 79 53 74M69 74Q74 79 79 74" />
          </g>
        ) : mood === "celebrating" || mood === "proud" ? (
          <g fill="none" stroke={face} strokeWidth="3">
            <path d="M42 74Q48 66 54 74M68 74Q74 66 80 74" />
          </g>
        ) : (
          <motion.g
            fill={face}
            animate={blink ? { scaleY: [1, 1, 0.08, 1, 1] } : undefined}
            transition={{
              duration: 4.8,
              times: [0, 0.88, 0.91, 0.94, 1],
              repeat: Infinity,
            }}
            style={{ transformOrigin: "61px 74px" }}
          >
            <ellipse
              cx="48"
              cy="74"
              rx="4.5"
              ry={mood === "surprised" ? 8 : 6}
            />
            <ellipse
              cx="74"
              cy={mood === "thinking" ? 71 : 74}
              rx="4.5"
              ry="6"
            />
          </motion.g>
        )}
        <circle cx="38" cy="86" r="6" fill="#F07B6A" opacity=".65" />
        <circle cx="84" cy="86" r="6" fill="#F07B6A" opacity=".65" />
        <path
          d={
            mood === "surprised"
              ? "M56 92a6 7 0 1 0 12 0a6 7 0 1 0-12 0"
              : mood === "thinking"
                ? "M54 93Q63 88 70 91"
                : mood === "celebrating"
                  ? "M50 86Q62 105 74 86Z"
                  : mood === "sleepy"
                    ? "M55 90Q61 93 67 90"
                    : "M52 86Q61 97 70 86"
          }
          fill={mood === "celebrating" ? face : "none"}
          stroke={face}
          strokeWidth="3"
        />
      </g>
      {crown && (
        <path
          d="M40 23L46 9L55 17L61 4L69 17L78 9L84 23Z"
          fill="#E3B230"
          stroke="#B5861A"
          strokeWidth="2"
        />
      )}
    </svg>
  );
}
