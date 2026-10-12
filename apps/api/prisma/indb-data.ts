import ExcelJS from 'exceljs';
import {
  isPlainFastingStaple,
  normalizeSearchText,
  trigramSimilarity,
} from '@poshan/shared';
import type { FoodNutrient } from '@prisma/client';

export const INDB_NUTRIENT_KEYS = [
  'energyKcal',
  'proteinG',
  'carbsG',
  'fatG',
  'fiberG',
  'ironMg',
  'calciumMg',
  'vitaminB12Mcg',
  'vitaminDMcg',
  'sugarG',
  'sodiumMg',
] as const;
export type IndbNutrients = Pick<
  FoodNutrient,
  (typeof INDB_NUTRIENT_KEYS)[number]
>;
export type WorkbookRow = Record<string, unknown>;
export type IndbUnit = {
  name: string;
  gramsPerUnit: number;
  isDefault: boolean;
};
export type IndbRecord = {
  code: string;
  name: string;
  aliases: string[];
  primarySource: string;
  nutrients: IndbNutrients;
  units: IndbUnit[];
  notes: string[];
};
export type MatchableFood = {
  nameEn: string;
  nameHi: string | null;
  nameMr: string | null;
  aliases: string[];
};

export type PlausibilityStatus =
  | 'PASS'
  | 'OUTSIDE_GROUP_RANGE'
  | 'CHANGE_OVER_40_PERCENT'
  | 'OUTSIDE_RANGE_AND_CHANGE'
  | 'NO_CALORIE_DATA';

export function checkIndbEnergyPlausibility(
  name: string,
  previousKcal: number | null,
  candidateKcal: number | null,
): PlausibilityStatus {
  if (candidateKcal === null || !Number.isFinite(candidateKcal))
    return 'NO_CALORIE_DATA';

  const normalized = normalizeSearchText(name);
  const range = /\bboiled egg\b/.test(normalized)
    ? [130, 170]
    : /\b(kulfi|rabri|kheer|payasam|rasmalai|gulab jamun|lado[ou]|laddu|burfi|barfi|peda|sweetened milk|milk sweet|malpua|shrikhand)\b/.test(
          normalized,
        )
      ? [150, 450]
      : /\b(pakora|pakoda|bonda|bhaji|bhajia|fritter|samosa|kachori|vada|cutlet)\b/.test(
            normalized,
          )
        ? [250, 450]
        : /\b(dosa|uttapam|uttappa)\b/.test(normalized)
          ? [150, 250]
          : /\b(palak paneer|spinach paneer|paneer curry|paneer in .* sauce)\b/.test(
                normalized,
              )
            ? [100, 350]
            : /\b(dal|dhal|curry|curries)\b/.test(normalized)
              ? [60, 200]
              : null;
  const outsideRange = Boolean(
    range && (candidateKcal < range[0] || candidateKcal > range[1]),
  );
  const changedOver40 =
    previousKcal !== null &&
    previousKcal > 0 &&
    Math.abs(candidateKcal - previousKcal) / previousKcal > 0.4;

  if (outsideRange && changedOver40) return 'OUTSIDE_RANGE_AND_CHANGE';
  if (outsideRange) return 'OUTSIDE_GROUP_RANGE';
  if (changedOver40) return 'CHANGE_OVER_40_PERCENT';
  return 'PASS';
}

export function sourceNumber(value: unknown): number | null {
  if (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && !value.trim())
  )
    return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export async function workbookRows(filename: string): Promise<WorkbookRow[]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(filename);
  const sheet = book.worksheets[0];
  if (!sheet) throw new Error(`No worksheet in ${filename}`);
  const headers: string[] = [];
  sheet.getRow(1).eachCell((cell, column) => {
    headers[column - 1] = text(cell.value);
  });
  if (
    !headers.length ||
    new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length
  ) {
    throw new Error(`Missing or duplicate headers in ${filename}`);
  }
  const rows: WorkbookRow[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1 || row.getCell(1).value === null) return;
    const record: WorkbookRow = {};
    headers.forEach((header, column) => {
      const value = row.getCell(column + 1).value;
      record[header] =
        value && typeof value === 'object' && 'result' in value
          ? (value.result ?? null)
          : value && typeof value === 'object' && 'richText' in value
            ? value.richText.map((part) => part.text).join('')
            : value;
    });
    rows.push(record);
  });
  return rows;
}

export function recipeNames(name: string): string[] {
  const names = [name.trim()];
  const groups = [...name.matchAll(/\(([^)]+)\)/g)].map((match) =>
    match[1].trim(),
  );
  const qualifier =
    /\b(raw|cooked|fried|boiled|roasted|steamed|dried|baked|toasted|with|without|sweetened|unsweetened|dry|fresh)\b/i;
  if (groups.length && groups.every((group) => !qualifier.test(group))) {
    names.push(name.replace(/\([^)]*\)/g, '').trim());
    names.push(...groups.filter((group) => group.length >= 4));
  }
  for (const candidate of [...names]) {
    const parts = candidate.split('/').map((part) => part.trim());
    if (parts.length !== 2 || parts.some((part) => !part)) continue;
    names.push(parts[0]);
    const words = parts[0].split(/\s+/);
    names.push(
      parts[1].includes(' ') || words.length === 1
        ? parts[1]
        : [...words.slice(0, -1), parts[1]].join(' '),
    );
  }
  return [...new Set(names.filter(Boolean))];
}

export function mapServing(
  row: WorkbookRow,
  serving: WorkbookRow | undefined,
): { units: IndbUnit[]; notes: string[] } {
  const label = text(serving?.servings_unit) || text(row.servings_unit);
  const notes = [text(serving?.remarks_1), text(serving?.remarks_2)].filter(
    Boolean,
  );
  const gramsUnit: IndbUnit = { name: 'g', gramsPerUnit: 1, isDefault: true };
  if (!label)
    return {
      units: [gramsUnit],
      notes: [...notes, 'Missing serving label; grams only.'],
    };
  const ratios = ['energy_kcal', 'protein_g', 'carb_g', 'fat_g', 'fibre_g']
    .flatMap((key) => {
      const per100 = sourceNumber(row[key]);
      const portion = sourceNumber(row[`unit_serving_${key}`]);
      return per100 !== null && per100 > 0 && portion !== null && portion > 0
        ? [(portion / per100) * 100]
        : [];
    })
    .sort((left, right) => left - right);
  const grams = ratios[Math.floor(ratios.length / 2)];
  if (
    ratios.length < 2 ||
    !grams ||
    ratios.some((ratio) => Math.abs(ratio - grams) / grams > 0.02)
  ) {
    return {
      units: [gramsUnit],
      notes: [
        ...notes,
        `Serving "${label}" lacks consistent mass ratios; grams only.`,
      ],
    };
  }
  const lower = label.toLowerCase();
  const name = /bowl/.test(lower)
    ? 'katori'
    : /glass/.test(lower)
      ? 'glass'
      : /cup/.test(lower)
        ? 'cup'
        : /plate|dish/.test(lower)
          ? 'plate'
          : lower === 'tablespoon'
            ? 'spoon'
            : lower === 'gm' || lower === 'g'
              ? 'g'
              : lower === 'ml'
                ? 'ml'
                : label;
  notes.push(
    `Source serving: ${label}; equivalent mass ${grams.toFixed(2)} g derived from ${ratios.length} consistent nutrient ratios, not measured.`,
  );
  if (
    grams < 2 ||
    grams >
      (/glass|cup/.test(lower)
        ? 400
        : /bowl|plate|dish/.test(lower)
          ? 600
          : 300)
  ) {
    return {
      units: [gramsUnit],
      notes: [
        ...notes,
        'Unusual derived serving mass; grams only pending review.',
      ],
    };
  }
  if (name === 'g') return { units: [gramsUnit], notes };
  if (name === 'ml')
    return {
      units: [gramsUnit],
      notes: [...notes, 'No measured density for ml; grams only.'],
    };
  return {
    units: [
      { name, gramsPerUnit: Math.round(grams * 100) / 100, isDefault: true },
      { ...gramsUnit, isDefault: false },
    ],
    notes,
  };
}

function byCode(rows: WorkbookRow[], key: string): Map<string, WorkbookRow> {
  const result = new Map<string, WorkbookRow>();
  for (const row of rows) {
    const code = text(row[key]);
    if (!code || result.has(code))
      throw new Error(`Missing or duplicate ${key}: ${code}`);
    result.set(code, row);
  }
  return result;
}

export function mapIndbRows(
  nutrients: WorkbookRow[],
  names: WorkbookRow[],
  servings: WorkbookRow[],
): IndbRecord[] {
  const nutrientCodes = byCode(nutrients, 'food_code');
  const nameCodes = byCode(names, 'recipe_code');
  const servingCodes = byCode(servings, 'recipe_code');
  for (const code of [...nameCodes.keys(), ...servingCodes.keys()]) {
    if (!nutrientCodes.has(code))
      throw new Error(`Recipe ${code} has no nutrient record`);
  }
  return [...nutrientCodes].map(([code, row]) => {
    const nameRow = nameCodes.get(code);
    const name = text(row.food_name) || text(nameRow?.recipe_name);
    if (!name) throw new Error(`Food ${code} has no name`);
    const d2 = sourceNumber(row.vitd2_ug);
    const d3 = sourceNumber(row.vitd3_ug);
    const mapped: IndbNutrients = {
      energyKcal: sourceNumber(row.energy_kcal),
      proteinG: sourceNumber(row.protein_g),
      carbsG: sourceNumber(row.carb_g),
      fatG: sourceNumber(row.fat_g),
      fiberG: sourceNumber(row.fibre_g),
      ironMg: sourceNumber(row.iron_mg),
      calciumMg: sourceNumber(row.calcium_mg),
      vitaminB12Mcg: sourceNumber(row.vitb12_ug),
      vitaminDMcg: d2 !== null && d3 !== null ? d2 + d3 : null,
      sugarG: null,
      sodiumMg: sourceNumber(row.sodium_mg),
    };
    const portion = mapServing(row, servingCodes.get(code));
    const notes = [
      `INDB primary source: ${text(row.primarysource) || 'not specified'}.`,
      ...portion.notes,
    ];
    const missing = INDB_NUTRIENT_KEYS.filter((key) => mapped[key] === null);
    if (missing.length)
      notes.push(
        `Not supplied: ${missing.join(', ')}. Free sugar is not total sugar.`,
      );
    if ((mapped.energyKcal ?? 0) > 500 || (mapped.fatG ?? 0) > 50)
      notes.push(
        'High source energy/fat per 100 g; needs review, values retained unchanged.',
      );
    return {
      code,
      name,
      primarySource: text(row.primarysource),
      nutrients: mapped,
      units: portion.units,
      notes,
      aliases: [
        ...new Set(
          [name, text(nameRow?.recipe_name), text(nameRow?.recipe_name_org)]
            .flatMap(recipeNames)
            .filter((alias) => alias && alias !== name),
        ),
      ],
    };
  });
}

export function matchIndbFood(food: MatchableFood, records: IndbRecord[]) {
  const names = [food.nameEn, food.nameHi, food.nameMr, ...food.aliases]
    .filter((name): name is string => Boolean(name))
    .map(normalizeSearchText);
  const candidates = records
    .map((record) => {
      const sourceNames = [record.name, ...record.aliases].map(
        normalizeSearchText,
      );
      const exact = sourceNames.some((name) => names.includes(name));
      const score = exact
        ? 1
        : Math.max(
            0,
            ...names.flatMap((name) =>
              sourceNames.map((source) => trigramSimilarity(name, source)),
            ),
          );
      return { record, score, exact };
    })
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.record.code.localeCompare(right.record.code),
    );
  const exact = candidates.filter((candidate) => candidate.exact);
  const rawState = /\b(raw|uncooked|flour|powder|dried)\b/i
    .exec(food.nameEn)?.[1]
    ?.toLowerCase();
  const best = candidates[0];
  const stateConflict = Boolean(
    best &&
    ((rawState &&
      !new RegExp(`\\b${rawState}\\b`, 'i').test(best.record.name)) ||
      (isPlainFastingStaple(food.nameEn) &&
        !isPlainFastingStaple(best.record.name))),
  );
  return {
    candidate: best?.score >= 0.3 ? best.record : null,
    confident: exact.length === 1 && !stateConflict,
    reason: stateConflict
      ? 'Raw/preparation state differs'
      : exact.length > 1
        ? 'Ambiguous exact name/alias'
        : exact.length === 1
          ? 'Unique exact normalized name/alias'
          : 'No exact name/alias; manual review only',
    alternatives: candidates
      .slice(0, 5)
      .filter((candidate) => candidate.score >= 0.3)
      .map(
        (candidate) => `${candidate.record.code}:${candidate.score.toFixed(3)}`,
      )
      .join('; '),
  };
}
