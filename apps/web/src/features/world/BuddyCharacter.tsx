import { motion } from "framer-motion";
import type { BuddyAppearance, BuddyType } from "@poshan/shared";
import { BuddyAvatar } from "../../components/BuddyAvatar.tsx";
import type { BuddyAction } from "./buddy-life.ts";

const COLOURS: Record<BuddyType, string> = {
  MANGO: "#F6A93B",
  KELA: "#F5D547",
  CHIKOO: "#A0703F",
  AMROOD: "#A6CF5E",
  JAMUN: "#633779",
  NARIYAL: "#986539",
  SANTRA: "#F28C28",
  ANAAR: "#C8374A",
};
const GAITS: Record<BuddyType, { tilt: number; lift: number; beat: number }> = {
  MANGO: { tilt: 7, lift: 3, beat: 0.65 },
  KELA: { tilt: 3, lift: 13, beat: 0.5 },
  CHIKOO: { tilt: 5, lift: 2, beat: 0.9 },
  AMROOD: { tilt: 2, lift: 9, beat: 0.6 },
  JAMUN: { tilt: 3, lift: 4, beat: 0.8 },
  NARIYAL: { tilt: 8, lift: 3, beat: 0.85 },
  SANTRA: { tilt: 4, lift: 11, beat: 0.5 },
  ANAAR: { tilt: 5, lift: 8, beat: 0.6 },
};

export function BuddyCharacter({
  appearance,
  action,
  reduced = false,
}: {
  appearance: BuddyAppearance;
  action: BuddyAction;
  reduced?: boolean;
}) {
  const { buddyType, buddyName, clothes } = appearance;
  const colour = COLOURS[buddyType];
  const gait = GAITS[buddyType];
  const active = !reduced;
  const walking = action === "walk";
  const joyful = ["dance", "jump", "giggle", "high-five"].includes(action);
  const seated = ["sit", "read", "eat", "drink"].includes(action);
  const asleep = action === "sleep";
  const outfit = clothes.find((item) => item.slot === "outfit");
  const hat = clothes.find((item) => item.slot === "hat");
  const glasses = clothes.find((item) => item.slot === "accessory");
  const waving = ["wave", "high-five", "stretch"].includes(action);
  const armMotion = active
    ? waving
      ? [110, 140, 110]
      : walking
        ? [-22, 22, -22]
        : ["eat", "drink"].includes(action)
          ? [170, 195, 170]
          : action === "water-plant"
            ? [45, 70, 45]
            : joyful
              ? [30, 115, 30]
              : [0, 3, 0]
    : 0;
  return (
    <motion.g
      data-buddy-action={action}
      data-buddy-type={buddyType}
      animate={
        active
          ? {
              y:
                walking || joyful
                  ? [0, -(joyful ? 12 : gait.lift), 0]
                  : [0, -1.5, 0],
              rotate: asleep
                ? 80
                : walking || action === "dance"
                  ? [-gait.tilt, gait.tilt, -gait.tilt]
                  : action === "giggle"
                    ? [-3, 3, -3]
                    : 0,
              scaleY: action === "stretch" ? [1, 1.07, 1] : [1, 1.012, 1],
            }
          : { opacity: 1, rotate: asleep ? 80 : 0 }
      }
      transition={
        reduced
          ? { duration: 0 }
          : {
              duration: walking || joyful ? gait.beat : 3.2,
              repeat: Infinity,
              ease: "easeInOut",
              rotate: {
                duration:
                  walking || action === "dance" || action === "giggle"
                    ? gait.beat
                    : 0.5,
                repeat:
                  walking || action === "dance" || action === "giggle"
                    ? Infinity
                    : 0,
              },
            }
      }
      style={{ originX: "60px", originY: "130px", transformBox: "view-box" }}
    >
      <motion.g
        animate={{
          rotate: active && walking ? [-22, 22, -22] : seated ? -48 : 0,
        }}
        transition={{
          duration: reduced ? 0 : gait.beat,
          repeat: active && walking ? Infinity : 0,
        }}
        style={{ originX: "47px", originY: "148px", transformBox: "view-box" }}
      >
        <path
          d="M47 145L43 171"
          stroke={colour}
          strokeWidth="12"
          strokeLinecap="round"
        />
        <ellipse
          cx="39"
          cy="174"
          rx="13"
          ry="6"
          fill={walking ? "#328CB8" : colour}
        />
      </motion.g>
      <motion.g
        animate={{
          rotate: active && walking ? [22, -22, 22] : seated ? 48 : 0,
        }}
        transition={{
          duration: reduced ? 0 : gait.beat,
          repeat: active && walking ? Infinity : 0,
        }}
        style={{ originX: "73px", originY: "148px", transformBox: "view-box" }}
      >
        <path
          d="M73 145L77 171"
          stroke={colour}
          strokeWidth="12"
          strokeLinecap="round"
        />
        <ellipse
          cx="81"
          cy="174"
          rx="13"
          ry="6"
          fill={walking ? "#328CB8" : colour}
        />
      </motion.g>
      <ellipse cx="60" cy="126" rx="28" ry="31" fill={colour} />
      <ellipse cx="59" cy="128" rx="18" ry="21" fill="white" opacity=".18" />
      {outfit && (
        <g data-worn={outfit.code}>
          {outfit.code === "dupatta" ? (
            <path
              d="M31 99Q65 118 88 100L80 159L63 150L76 122Q53 130 31 112Z"
              fill={outfit.color}
            />
          ) : (
            <>
              <path
                d="M34 100L60 108L86 100L92 119L83 124L85 154H35L37 124L28 119Z"
                fill={outfit.color}
              />
              <path
                d="M60 109V150"
                stroke="white"
                strokeWidth="2"
                opacity=".7"
              />
              {outfit.code === "cricket-jersey" && (
                <path
                  d="M47 126H73M51 132H69"
                  stroke="#F9D24A"
                  strokeWidth="4"
                />
              )}
            </>
          )}
        </g>
      )}
      <motion.g
        animate={{ rotate: armMotion }}
        transition={{
          duration: reduced ? 0 : waving ? 0.7 : gait.beat,
          repeat: active ? Infinity : 0,
        }}
        style={{ originX: "35px", originY: "109px", transformBox: "view-box" }}
      >
        <path
          d="M35 109Q19 114 14 132"
          fill="none"
          stroke={colour}
          strokeWidth="11"
          strokeLinecap="round"
        />
        <circle cx="14" cy="133" r="8" fill={colour} />
        {action === "high-five" && (
          <path
            d="M7 130L2 122M12 126L10 118M18 127L20 119"
            stroke={colour}
            strokeWidth="4"
            strokeLinecap="round"
          />
        )}
      </motion.g>
      <motion.g
        animate={{
          rotate:
            active && (action === "stretch" || joyful)
              ? [-20, -110, -20]
              : active && walking
                ? [22, -22, 22]
                : 0,
        }}
        transition={{
          duration: reduced ? 0 : gait.beat,
          repeat:
            active && (action === "stretch" || joyful || walking)
              ? Infinity
              : 0,
        }}
        style={{ originX: "85px", originY: "109px", transformBox: "view-box" }}
      >
        <path
          d="M85 109Q101 114 106 132"
          fill="none"
          stroke={colour}
          strokeWidth="11"
          strokeLinecap="round"
        />
        <circle cx="106" cy="133" r="8" fill={colour} />
      </motion.g>
      <motion.g
        animate={{ rotate: active && action === "wave" ? [0, -7, 0] : 0 }}
        transition={{
          duration: reduced ? 0 : 1,
          repeat: active && action === "wave" ? Infinity : 0,
        }}
        style={{ originX: "60px", originY: "75px", transformBox: "view-box" }}
      >
        <svg x="13" y="-3" width="94" height="106" viewBox="0 0 120 135">
          <BuddyAvatar
            type={buddyType}
            name={buddyName}
            size={120}
            mood={
              asleep || action === "stretch"
                ? "sleepy"
                : joyful
                  ? "celebrating"
                  : "happy"
            }
            blink={active && !asleep}
          />
        </svg>
        {hat && (
          <g data-worn={hat.code}>
            <path d="M25 25Q25 -2 62 -2Q88 -2 92 25Z" fill={hat.color} />
            <path
              d="M21 25H103"
              stroke={hat.color}
              strokeWidth="9"
              strokeLinecap="round"
            />
          </g>
        )}
        {glasses && (
          <g
            data-worn={glasses.code}
            fill={glasses.color}
            stroke="#24343B"
            strokeWidth="3"
          >
            <path d="M39 48H57V59Q48 68 39 59ZM64 48H83V59Q73 68 64 59Z" />
            <path d="M57 51H64M32 48H39M83 48H90" />
          </g>
        )}
      </motion.g>
      {action === "read" && (
        <g>
          <path
            d="M20 124L58 132L97 124V151L58 158L20 150Z"
            fill="#518BBA"
            stroke="#F8FAEF"
            strokeWidth="3"
          />
          <path d="M58 132V158" stroke="#F8FAEF" strokeWidth="2" />
        </g>
      )}
      {action === "drink" && (
        <g>
          <path
            d="M13 104H36L33 131H17Z"
            fill="#D8F3FF"
            stroke="#4685A0"
            strokeWidth="2"
          />
          <path d="M17 117H33L31 129H19Z" fill="#68C8E4" />
        </g>
      )}
      {action === "water-plant" && (
        <g fill="#589FC5">
          <path d="M7 120H31V140H7ZM31 125L49 116L52 121L31 134Z" />
          <path
            d="M13 119Q13 108 25 116"
            fill="none"
            stroke="#589FC5"
            strokeWidth="4"
          />
        </g>
      )}
      {asleep && (
        <motion.g
          animate={active ? { y: [0, -12], opacity: [0, 1, 0] } : undefined}
          transition={{ duration: 3, repeat: Infinity }}
          fill="none"
          stroke="#6879A5"
          strokeWidth="3"
        >
          <path d="M96 35H108L96 47H108M107 13H119L107 25H119" />
        </motion.g>
      )}
    </motion.g>
  );
}
