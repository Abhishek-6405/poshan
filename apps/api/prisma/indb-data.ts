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
  | 'NO_GROUP'
  | 'NO_CALORIE_DATA';

export const INDB_FOOD_GROUPS = [
  'dal/curry',
  'rice dish',
  'roti/bread',
  'fried snack',
  'sweet',
  'drink',
  'dairy',
  'egg/meat',
  'raw veg/fruit',
] as const;
export type IndbFoodGroup = (typeof INDB_FOOD_GROUPS)[number];

export type MacroPlausibilityStatus =
  | 'PASS'
  | 'FAT_ENERGY_OVER_LIMIT'
  | 'CARBS_BELOW_MINIMUM'
  | 'FAT_AND_CARBS_OUTSIDE_LIMITS'
  | 'NO_MACRO_DATA';

const GROUP_MACRO_LIMITS: Record<
  IndbFoodGroup,
  { maxFatEnergyFraction: number; minimumCarbsG: number }
> = {
  'dal/curry': { maxFatEnergyFraction: 0.8, minimumCarbsG: 2 },
  'rice dish': { maxFatEnergyFraction: 0.8, minimumCarbsG: 10 },
  'roti/bread': { maxFatEnergyFraction: 0.8, minimumCarbsG: 15 },
  'fried snack': { maxFatEnergyFraction: 0.8, minimumCarbsG: 20 },
  sweet: { maxFatEnergyFraction: 0.8, minimumCarbsG: 10 },
  drink: { maxFatEnergyFraction: 0.75, minimumCarbsG: 0 },
  dairy: { maxFatEnergyFraction: 0.9, minimumCarbsG: 0 },
  'egg/meat': { maxFatEnergyFraction: 0.9, minimumCarbsG: 0 },
  'raw veg/fruit': { maxFatEnergyFraction: 0.7, minimumCarbsG: 0 },
};

export function checkIndbMacroPlausibility(
  group: IndbFoodGroup,
  nutrients: Pick<IndbNutrients, 'energyKcal' | 'fatG' | 'carbsG'>,
) {
  const { energyKcal, fatG, carbsG } = nutrients;
  const limits = GROUP_MACRO_LIMITS[group];
  if (energyKcal === null || fatG === null || carbsG === null)
    return {
      status: 'NO_MACRO_DATA' as const,
      fatEnergyPct: null,
      minimumCarbsG: limits.minimumCarbsG,
    };
  const fatEnergyPct =
    energyKcal > 0 ? (fatG * 9 * 100) / energyKcal : fatG > 0 ? Infinity : 0;
  const highFat = fatEnergyPct > limits.maxFatEnergyFraction * 100;
  const lowCarbs = carbsG < limits.minimumCarbsG;
  const status =
    highFat && lowCarbs
      ? 'FAT_AND_CARBS_OUTSIDE_LIMITS'
      : highFat
        ? 'FAT_ENERGY_OVER_LIMIT'
        : lowCarbs
          ? 'CARBS_BELOW_MINIMUM'
          : 'PASS';
  return { status, fatEnergyPct, minimumCarbsG: limits.minimumCarbsG };
}

const COMMON_DISH_ANCHORS = [
  {
    name: 'roti',
    pattern: /^(roti|chapati|phulka|chapati roti|plain roti|whole wheat roti)$/,
    minimum: 240,
    maximum: 320,
  },
  {
    name: 'aloo paratha',
    pattern: /\b(aloo|potato) (paratha|parantha)\b/,
    minimum: 240,
    maximum: 320,
  },
  {
    name: 'paneer butter masala',
    pattern: /\b(paneer butter masala|paneer makhani|paneer in butter sauce)\b/,
    minimum: 170,
    maximum: 260,
  },
  { name: 'samosa', pattern: /\bsamosa\b/, minimum: 250, maximum: 330 },
] as const;

export function checkIndbDishAnchor(
  name: string,
  aliases: string[],
  energyKcal: number | null,
) {
  const names = [name, ...aliases].map(normalizeSearchText);
  const anchor = COMMON_DISH_ANCHORS.find(({ pattern }) =>
    names.some((value) => pattern.test(value)),
  );
  if (!anchor || energyKcal === null)
    return { status: 'NO_ANCHOR' as const, anchor: '', range: null };
  return {
    status:
      energyKcal < anchor.minimum || energyKcal > anchor.maximum
        ? ('OUTSIDE_ANCHOR_RANGE' as const)
        : ('PASS' as const),
    anchor: anchor.name,
    range: [anchor.minimum, anchor.maximum] as const,
  };
}

function ingredientWords(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(ingredientWords);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, entry]) =>
    /^(name|ingredient|food|items|ingredients)$/i.test(key)
      ? ingredientWords(entry)
      : [],
  );
}

export function classifyIndbFoodGroup(
  name: string,
  ingredients: unknown = null,
  aliases: string[] = [],
): IndbFoodGroup | null {
  const text = normalizeSearchText(
    [name, ...aliases, ...ingredientWords(ingredients)].join(' '),
  );
  if (
    /\b(tea|chai|coffee|juice|drink|beverage|punch|lemonade|cooler|water|sherbet|sharbat|milkshake|smoothie|lassi|chaas|buttermilk|cocoa|chocolate|squash|gin|cocktail|soup|stock|consomme|jal jeera|mintade|canjee|gingo|thandai)\b/.test(
      text,
    )
  )
    return 'drink';
  if (
    /\b(sweet|dessert|halwa|halva|kheer|payasam|kulfi|rabri|rasmalai|gulab jamun|lado[ou]|laddu|burfi|barfi|peda|malpua|mal pua|jalebi|shrikhand|sweetened milk|cake|gateau|pastry|cookies?|biscuits?|ice cream|pudding|phirni|custard|souffle|mousse|meringue|eclairs?|choux|tart|chikki|gujiya|ghujia|gunjia|chenna murki|chum chum|rasbhari|rajbogh|rasgulla|pavlova|apricot fool|crunchy butterscotch|jam filling|chocolate glace icing|glace icing|royal icing|frosting|gum icing|shahi tukre|putharekulu|chhena poda|kesari bath|sweet pie|coconut finger|charlotte rousse|melting moments|dil bahar|preserves|marmalade|murabba|ginger candy)\b/.test(
      text,
    )
  )
    return 'sweet';
  if (
    /\b(egg|eggs|omelette|omelet|anda|chicken|murgh|meat|mutton|lamb|beef|pork|fish|machli|meen|prawn|shrimp|seafood|keema|salami|sausage|bacon|ham|kebab|kabob|yakhani|roghan josh|bolognese)\b/.test(
      text,
    )
  )
    return 'egg/meat';
  if (
    /\b(pakora|pakoda|pakodies|bonda|bhaji|bhajia|fritter|samosa|kachori|vada|cutlet|farsan|sev|namkeen|bhujia|fried snack|chips|wafers|crisps|fries|mathri|namak paras?|tikki|muthias?|dhokla|bhel|chaat|puffs?|patties|handvo|gobi 65|veg manchurian|yam fried|papdi|khakhra)\b/.test(
      text,
    )
  )
    return 'fried snack';
  if (
    /\b(dairy|milk|curd|dahi|yogurt|yoghurt|paneer|paaner|cheese|cream|ghee|butter|cottage cheese|raita|chaman)\b/.test(
      text,
    )
  )
    return 'dairy';
  if (
    /\b(roti|chapati|paratha|parantha|bhakri|naan|bread|pav|kulcha|thepla|flatbread|toast|bun|roll|sandwich|burger|pizza|cracker|poori|puri|bhatura|bhature|pancake|chilla|cheela|flour|atta|maida|pie)\b/.test(
      text,
    )
  )
    return 'roti/bread';
  if (
    /\b(rice|bhat|bhaat|pulao|pulav|biryani|khichdi|khichri|poha|aval|flattened rice|dosa|dosai|uttapam|uttappa|idli|idiyappam|pongal|upma|puttu|appam|porridge|cereal|noodles?|chow ?mein|pasta|penne|wheat flakes|puffed wheat|daliya|macaroni|spaghetti|lasagne|vermicelli|tahar|infant food|shishu ahar|pearl millet infant)\b/.test(
      text,
    )
  )
    return 'rice dish';
  if (
    /\b(dal|dhal|lentils?|pulses?|rajma|kidney beans?|chole|channa?|chana|chickpeas?|beans?|urad|matar|sambar|sambhar|rasam|curry|sabzi|sabji|subji|masala|stew|gravy|korma|kofta|saag|sag|avial|chutney|dum aloo|kadhi|dalma|dhansak|jalfrezi|mushroom matar|soya chunks|soy chunks|dry arbi|arbi|jackfruit|karela|bittergourd|roast potatoes|stuffed .*potatoes|stuffed (tomatoes|tomato|vegetables|round gourd|bittergourd|bottle gourd)|baked vegetables|stir fry|stir fried|vegetable mix|vegetables|yakhni|fricassee|sauce|dressing|dip|mayonnaise|mayo|pickle|achaar|achar|tadka|baghar|spice blend|seasoning|sajina)\b/.test(
      text,
    )
  )
    return 'dal/curry';
  if (
    /\b(raw|fresh|uncooked|salad|slaw|coleslaw|fruit|apple|banana|orange|guava|papaya|mango|grape|pear|peach|plum|watermelon|melon|pineapple|starfruit|strawberry|cucumber|tomato|carrot|spinach|lettuce|cabbage|capsicum|bell pepper|broccoli|cauliflower|brinjal|eggplant|okra|onion|potato|preserves|pickles?|pickled|mustard greens|achaar|achar)\b/.test(
      text,
    )
  )
    return 'raw veg/fruit';
  return null;
}

export function indbFoodGroupRange(
  group: IndbFoodGroup,
  name: string,
): readonly [number, number] {
  const normalized = normalizeSearchText(name);
  switch (group) {
    case 'dal/curry':
      return [60, 250];
    case 'rice dish':
      return /\b(dosa|dosai|uttapam|uttappa)\b/.test(normalized)
        ? [150, 250]
        : [70, 450];
    case 'roti/bread':
      return [100, 450];
    case 'fried snack':
      return [200, 500];
    case 'sweet':
      return /\b(kulfi|rabri|kheer|payasam|rasmalai|gulab jamun|lado[ou]|laddu|burfi|barfi|peda|shrikhand)\b/.test(
        normalized,
      )
        ? [150, 450]
        : [120, 550];
    case 'drink':
      return [0, 350];
    case 'dairy':
      if (/\b(ghee|butter)\b/.test(normalized)) return [600, 900];
      if (/\b(curd|dahi|yogurt|yoghurt)\b/.test(normalized)) return [30, 200];
      if (/\b(paneer|cheese|cottage cheese)\b/.test(normalized))
        return [100, 450];
      return [30, 250];
    case 'egg/meat':
      if (/\b(boiled egg|hard boiled egg|ubla anda)\b/.test(normalized))
        return [130, 170];
      if (/\b(egg|anda)\b/.test(normalized)) return [70, 400];
      return [60, 500];
    case 'raw veg/fruit':
      return [5, 250];
  }
}

export function checkIndbEnergyPlausibility(
  name: string,
  previousKcal: number | null,
  candidateKcal: number | null,
  ingredients: unknown = null,
  aliases: string[] = [],
): PlausibilityStatus {
  if (candidateKcal === null || !Number.isFinite(candidateKcal))
    return 'NO_CALORIE_DATA';

  const group = classifyIndbFoodGroup(name, ingredients, aliases);
  if (!group) return 'NO_GROUP';
  const [minimum, maximum] = indbFoodGroupRange(group, name);
  const outsideRange = candidateKcal < minimum || candidateKcal > maximum;
  const changedOver40 =
    previousKcal !== null &&
    previousKcal > 0 &&
    Math.abs(candidateKcal - previousKcal) / previousKcal > 0.4;

  if (outsideRange && changedOver40) return 'OUTSIDE_RANGE_AND_CHANGE';
  if (outsideRange) return 'OUTSIDE_GROUP_RANGE';
  if (changedOver40) return 'CHANGE_OVER_40_PERCENT';
  return 'PASS';
}

export function evaluateIndbFoodPlausibility(
  name: string,
  aliases: string[],
  nutrients: Pick<IndbNutrients, 'energyKcal' | 'fatG' | 'carbsG'>,
  previousKcal: number | null,
  ingredients: unknown = null,
) {
  const group = classifyIndbFoodGroup(name, ingredients, aliases);
  const groupRange = group ? indbFoodGroupRange(group, name) : null;
  const energyStatus = checkIndbEnergyPlausibility(
    name,
    previousKcal,
    nutrients.energyKcal,
    ingredients,
    aliases,
  );
  const macroCheck = group
    ? checkIndbMacroPlausibility(group, nutrients)
    : {
        status: 'NO_MACRO_DATA' as const,
        fatEnergyPct: null,
        minimumCarbsG: null,
      };
  const anchorCheck = checkIndbDishAnchor(name, aliases, nutrients.energyKcal);
  const energyFailed =
    !group ||
    energyStatus === 'NO_GROUP' ||
    energyStatus === 'OUTSIDE_GROUP_RANGE' ||
    energyStatus === 'CHANGE_OVER_40_PERCENT' ||
    energyStatus === 'OUTSIDE_RANGE_AND_CHANGE';
  const macroFailed =
    macroCheck.status !== 'PASS' && macroCheck.status !== 'NO_MACRO_DATA';
  const anchorFailed = anchorCheck.status === 'OUTSIDE_ANCHOR_RANGE';
  return {
    group,
    groupRange,
    energyStatus,
    macroCheck,
    anchorCheck,
    restorePreviousNutrients: energyFailed && !macroFailed && !anchorFailed,
    failed: energyFailed || macroFailed || anchorFailed,
    status: !group
      ? 'NO_GROUP'
      : energyFailed
        ? energyStatus
        : anchorFailed
          ? 'OUTSIDE_ANCHOR_RANGE'
          : macroFailed
            ? 'OUTSIDE_MACRO_LIMITS'
            : energyStatus,
  };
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
      ].filter((alias) => {
        const normalizedAlias = normalizeSearchText(alias);
        const normalizedName = normalizeSearchText(name);
        return (
          name.includes('/') ||
          !(
            !normalizedAlias.includes(' ') &&
            normalizedName.split(' ').includes(normalizedAlias)
          )
        );
      }),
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
