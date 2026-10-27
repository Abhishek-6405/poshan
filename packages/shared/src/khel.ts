import { z } from "zod";

export const ThaliThemeSchema = z.enum([
  "CLASSIC",
  "SOUTH_INDIAN",
  "GUJARATI",
  "PUNJABI",
  "MAHARASHTRIAN",
  "NAVRATRI",
]);
export type ThaliTheme = z.infer<typeof ThaliThemeSchema>;
export const THALI_THEMES = ThaliThemeSchema.options;
export const ThaliBestScoresSchema = z.record(ThaliThemeSchema, z.number());
export const THALI_THEME_LABELS: Record<ThaliTheme, string> = {
  CLASSIC: "Classic thali",
  SOUTH_INDIAN: "South Indian",
  GUJARATI: "Gujarati",
  PUNJABI: "Punjabi",
  MAHARASHTRIAN: "Maharashtrian",
  NAVRATRI: "Navratri",
};

export function themeMatchesFood(
  food: {
    nameEn?: string;
    name?: string;
    aliases?: string[];
    festivalModes?: string[];
  },
  theme: ThaliTheme,
): boolean {
  if (theme === "CLASSIC") return true;
  const name = [food.nameEn, food.name, ...(food.aliases ?? [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const common =
    /\b(curd|raita|milk|salad|cucumber|carrot|banana|apple|buttermilk|lassi)\b/;
  if (theme === "NAVRATRI") {
    if (
      /\b(onion|garlic|chicken|mutton|fish|egg|wheat|roti|rice|dal|rajma|chole|bread|sandwich|burger|pizza|noodles|pasta|poha|upma|besan|maida|semolina)\b/.test(
        name,
      )
    )
      return false;
    return (
      Boolean(food.festivalModes?.includes("NAVRATRI")) ||
      /\b(sabudana|sago|rajgira|amaranth|kuttu|singhara|makhana|sweet potato|potato|curd|milk|paneer|banana|apple|peanut|peanuts)\b/.test(
        name,
      )
    );
  }
  const patterns = {
    SOUTH_INDIAN:
      /\b(idli|dosa|uttapam|sambar|rasam|rice|pongal|upma|avial|poriyal|coconut|vada)\b/,
    GUJARATI:
      /\b(thepla|dhokla|handvo|undhiyu|khichdi|kadhi|rotli|rotla|dal|shaak|shrikhand|patra)\b/,
    PUNJABI:
      /\b(roti|naan|paratha|rajma|chole|paneer|dal|saag|palak|rice|aloo|lassi|kulcha)\b/,
    MAHARASHTRIAN:
      /\b(bhakri|roti|chapati|poha|pohe|misal|usal|varan|bhaat|bhat|pithla|thalipeeth|sabudana|amti|dal|modak|zunka)\b/,
  };
  return common.test(name) || patterns[theme].test(name);
}

export function bestThaliScores(
  sessions: readonly { score: number; payload: unknown }[],
): Partial<Record<ThaliTheme, number>> {
  const best: Partial<Record<ThaliTheme, number>> = {};
  for (const session of sessions) {
    const parsed = z
      .object({ theme: ThaliThemeSchema.default("CLASSIC") })
      .safeParse(session.payload);
    if (!parsed.success || !Number.isFinite(session.score)) continue;
    const theme = parsed.data.theme;
    best[theme] = Math.max(best[theme] ?? 0, session.score);
  }
  return best;
}
