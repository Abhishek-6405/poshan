import { t, useLocale } from "../i18n/index.ts";
import {
  BUDDIES,
  BuddyTypeSchema,
  defaultBuddyName,
  type BuddySettings,
  type BuddyType,
} from "@poshan/shared";
import { BuddyAvatar } from "./BuddyAvatar.tsx";
import { Card } from "./ui.tsx";
import { motion, useReducedMotion } from "framer-motion";
export function BuddyPicker({
  value,
  onChange,
}: {
  value: BuddySettings;
  onChange: (value: BuddySettings) => void;
}) {
  useLocale();
  const reduceMotion = useReducedMotion();
  function pick(type: BuddyType) {
    onChange({ buddyType: type, buddyName: defaultBuddyName(type) });
  }
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-3xl font-extrabold">{t("Pick your food buddy")}</h1>
        <p className="text-muted">
          {t("They grow with every healthy check-in.")}
        </p>
      </header>
      <Card className="flex items-center gap-4">
        <motion.div
          key={value.buddyType}
          initial={false}
          animate={
            reduceMotion
              ? { y: 0, rotate: 0 }
              : { y: [0, -8, 0], rotate: [0, -3, 3, 0] }
          }
          transition={{ duration: reduceMotion ? 0 : 0.45 }}
          className="shrink-0"
        >
          <BuddyAvatar
            type={value.buddyType}
            name={value.buddyName}
            mood="happy"
            size={100}
          />
        </motion.div>
        <div>
          <h2 className="text-2xl font-bold">
            {t(BUDDIES[value.buddyType].label)}
          </h2>
          <p className="text-muted leading-snug">
            {t(BUDDIES[value.buddyType].description)}
          </p>
        </div>
      </Card>
      <div
        className="grid grid-cols-4 gap-2"
        role="radiogroup"
        aria-label={t("Food buddy")}
      >
        {BuddyTypeSchema.options.map((type) => (
          <button
            key={type}
            type="button"
            role="radio"
            aria-checked={value.buddyType === type}
            className="buddy-option"
            onClick={() => pick(type)}
          >
            <BuddyAvatar type={type} size={52} />
            {t(BUDDIES[type].label)}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1 font-semibold">
        {t("Give your buddy a name")}
        <input
          value={value.buddyName}
          maxLength={40}
          onChange={(event) =>
            onChange({ ...value, buddyName: event.target.value })
          }
          className="h-13 rounded-2xl border-2 border-control-border bg-control px-4 font-heading text-xl"
        />
      </label>
      <p className="text-sm text-muted">
        {t(
          "You can switch buddies later from your profile. Your buddy's level stays with you.",
        )}
      </p>
    </div>
  );
}
