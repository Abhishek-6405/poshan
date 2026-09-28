/**
 * Rule-based meal text parsing for English and Hinglish, e.g.
 * "2 roti, 1 katori dal" or "maine lunch mein do roti aur ek katori dal khayi".
 * Returns quantity / unit / food words only; matching to real foods happens in the API.
 */

export type ParsedTextItem = {
  /** The piece of text this item came from. */
  raw: string;
  quantity: number;
  /** Canonical unit (katori, plate, piece, glass, cup, spoon, handful, serving, g, ml) or null. */
  unit: string | null;
  /** Words left over to search foods with. */
  foodQuery: string;
  /** false when no number was written and quantity defaulted to 1. */
  quantityGiven: boolean;
};

const NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  half: 0.5,
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  che: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  aadha: 0.5,
  adha: 0.5,
  aadhi: 0.5,
  adhi: 0.5,
  sawa: 1.25,
  dedh: 1.5,
  dhai: 2.5,
  dhaai: 2.5,
};

const UNIT_WORDS: Record<string, string> = {
  katori: "katori",
  katoris: "katori",
  vati: "katori",
  wati: "katori",
  bowl: "katori",
  bowls: "katori",
  plate: "plate",
  plates: "plate",
  piece: "piece",
  pieces: "piece",
  pc: "piece",
  pcs: "piece",
  nos: "piece",
  glass: "glass",
  glasses: "glass",
  cup: "cup",
  cups: "cup",
  spoon: "spoon",
  spoons: "spoon",
  tbsp: "spoon",
  tsp: "spoon",
  chamach: "spoon",
  chammach: "spoon",
  chamcha: "spoon",
  handful: "handful",
  handfuls: "handful",
  mutthi: "handful",
  muthi: "handful",
  serving: "serving",
  servings: "serving",
  g: "g",
  gm: "g",
  gms: "g",
  gram: "g",
  grams: "g",
  ml: "ml",
};

/** Words that carry no food meaning in English/Hinglish meal sentences. */
const FILLER_WORDS = new Set([
  "i",
  "had",
  "ate",
  "eaten",
  "drank",
  "have",
  "for",
  "of",
  "some",
  "my",
  "today",
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "snacks",
  "maine",
  "mene",
  "mein",
  "me",
  "mai",
  "aaj",
  "nashta",
  "nashte",
  "khaya",
  "khayi",
  "khaye",
  "khaaya",
  "khai",
  "piya",
  "pi",
  "pee",
  "liya",
  "li",
  "thoda",
  "thodi",
]);

/** Item separators: commas, "and", "aur", "+", "&", semicolons and new lines. */
const SEPARATOR_RE = /\s*(?:,|;|\n|\+|&|\band\b|\baur\b|\bor\b)\s*/i;

function parseNumber(token: string): number | null {
  if (token in NUMBER_WORDS) return NUMBER_WORDS[token] ?? null;
  if (token === "½") return 0.5;
  const fraction = /^(\d+)\/(\d+)$/.exec(token);
  if (fraction) {
    const d = Number(fraction[2]);
    return d > 0 ? Number(fraction[1]) / d : null;
  }
  const n = Number(token.replace(",", "."));
  return /^\d+(?:[.,]\d+)?$/.test(token) && n > 0 ? n : null;
}

/** Splits "100g", "200ml", "2x", "x2" into separate tokens. */
function splitGlued(token: string): string[] {
  const glued = /^(\d+(?:[.,]\d+)?)([a-z]+)$/.exec(token);
  if (glued?.[1] && glued[2] && (glued[2] in UNIT_WORDS || glued[2] === "x")) {
    return glued[2] === "x" ? [glued[1]] : [glued[1], glued[2]];
  }
  const times = /^x(\d+(?:[.,]\d+)?)$/.exec(token);
  if (times?.[1]) return [times[1]];
  return [token];
}

function parseSegment(raw: string): ParsedTextItem | null {
  const tokens = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}½/.,\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .flatMap(splitGlued);

  let quantity: number | null = null;
  let unit: string | null = null;
  const words: string[] = [];

  for (const token of tokens) {
    const n: number | null = quantity === null ? parseNumber(token) : null;
    if (n !== null) {
      quantity = n;
      continue;
    }
    if (token === "a" || token === "an") continue;
    const u: string | undefined = unit === null ? UNIT_WORDS[token] : undefined;
    if (u) {
      unit = u;
      continue;
    }
    if (FILLER_WORDS.has(token) || /^[.,]+$/.test(token)) continue;
    words.push(token);
  }

  if (quantity === null && unit === null && words.length === 0) return null;
  return {
    raw: raw.trim(),
    quantity: quantity ?? 1,
    unit,
    foodQuery: words.join(" "),
    quantityGiven: quantity !== null,
  };
}

/**
 * Splits a sentence into items. A piece with a quantity/unit but no food words
 * ("poha, 1 plate") is merged into the item before it.
 */
export function parseMealText(text: string): ParsedTextItem[] {
  const items: ParsedTextItem[] = [];
  for (const segment of text.split(SEPARATOR_RE)) {
    const item = parseSegment(segment);
    if (!item) continue;
    const previous = items[items.length - 1];
    if (!item.foodQuery && previous && !previous.quantityGiven) {
      previous.quantity = item.quantity;
      previous.unit = item.unit ?? previous.unit;
      previous.quantityGiven = item.quantityGiven;
      previous.raw = `${previous.raw}, ${item.raw}`;
      continue;
    }
    if (item.foodQuery) items.push(item);
  }
  return items.slice(0, 20);
}
