import i18next from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import en from "./en.json";
import hi from "./hi.json";
import mr from "./mr.json";

export const LANGUAGE_STORAGE_KEY = "poshan-language";
export type AppLanguage = "en" | "hi" | "mr";

export function normalizeLanguage(value: string): AppLanguage {
  const language = value.toLowerCase().split("-")[0];
  return language === "hi" || language === "mr" ? language : "en";
}

function rememberedLanguage(): AppLanguage {
  try {
    return normalizeLanguage(
      localStorage.getItem(LANGUAGE_STORAGE_KEY) ?? "en",
    );
  } catch {
    return "en";
  }
}

void i18next.use(initReactI18next).init({
  lng: rememberedLanguage(),
  fallbackLng: "en",
  supportedLngs: ["en", "hi", "mr"],
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  resources: {
    en: { translation: en },
    hi: { translation: hi },
    mr: { translation: mr },
  },
});

export function setLanguage(value: string): void {
  const language = normalizeLanguage(value);
  void i18next.changeLanguage(language);
  document.documentElement.lang = language;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // The selected language still applies when browser storage is unavailable.
  }
}

document.documentElement.lang = i18next.language;

export function useLocale(): void {
  useTranslation();
}

const reverseKeys = new Map(
  [...Object.entries(hi), ...Object.entries(mr)]
    .filter(([key, value]) => key !== value)
    .map(([key, value]) => [value, key]),
);
const patterns = [en, hi, mr].flatMap((catalog) =>
  Object.entries(catalog)
    .filter(([key]) => key.includes("{{"))
    .map(([key, value]) => ({
      key,
      names: [...value.matchAll(/\{\{([^}]+)\}\}/g)].map((match) => match[1]),
      pattern: new RegExp(
        "^" +
          value
            .split(/\{\{[^}]+\}\}/)
            .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
            .join("(.+?)") +
          "$",
        "s",
      ),
    })),
);

export function t(key: string, values?: Record<string, unknown>): string {
  key = reverseKeys.get(key) ?? key;
  if (Object.hasOwn(en, key)) return String(i18next.t(key, values ?? {}));
  for (const entry of patterns) {
    const match = entry.pattern.exec(key);
    if (match && !match.slice(1).some((value) => /[.!?]\s/.test(value)))
      return String(
        i18next.t(
          entry.key,
          Object.fromEntries(
            entry.names.map((name, index) => [name, t(match[index + 1])]),
          ),
        ),
      );
  }
  if (normalizeLanguage(i18next.language) === "en") return key;
  const sentences = key.split(/(?<=[.!?])(?=\s+[A-Z])/);
  if (sentences.length > 1)
    return sentences
      .map((sentence) => sentence.match(/^\s*/)?.[0] + t(sentence.trim()))
      .join("");
  if (key.includes("\n"))
    return key
      .split("\n")
      .map((line) => t(line))
      .join("\n");
  if (
    /\d/.test(key) &&
    /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/.test(
      key,
    )
  ) {
    return key.replace(
      /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g,
      (month) => t(month),
    );
  }
  return key;
}

export function errorMessage(message: string): string {
  const translated = t(message);
  return normalizeLanguage(i18next.language) === "en" ||
    translated !== message ||
    !/[a-zA-Z]/.test(message)
    ? translated
    : t("Something went wrong. Please try again.");
}

type FoodDisplayName = {
  nameEn?: string;
  name?: string;
  nameHi?: string | null;
  nameMr?: string | null;
};

export function foodName(food: FoodDisplayName): string;
export function foodName(
  food: FoodDisplayName | null | undefined,
): string | undefined;
export function foodName(
  food: FoodDisplayName | null | undefined,
): string | undefined {
  if (!food) return undefined;
  const language = normalizeLanguage(i18next.language);
  return (
    (language === "hi"
      ? food.nameHi
      : language === "mr"
        ? food.nameMr
        : null
    )?.trim() ||
    food.nameEn ||
    food.name ||
    ""
  );
}

export function locale(): string {
  return `${normalizeLanguage(i18next.language)}-IN-u-nu-latn`;
}

export default i18next;
