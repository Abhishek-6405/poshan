import type { DietTags } from '@poshan/shared';

/** The subset of an Open Food Facts v2 product we read. */
export type OffProduct = {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  nutriments?: Record<string, unknown>;
  ingredients_analysis_tags?: string[];
  labels_tags?: string[];
  allergens_tags?: string[];
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  serving_size?: string;
  product_quantity?: number | string;
  product_quantity_unit?: string;
  quantity?: string;
};

export type OffFoodDraft = {
  nameEn: string;
  brand: string | null;
  barcode: string;
  dietTags: DietTags;
  nutrients: {
    energyKcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number | null;
    sugarG: number | null;
    sodiumMg: number | null;
  };
  servingUnits: { name: string; gramsPerUnit: number; isDefault: boolean }[];
};

const KJ_PER_KCAL = 4.184;

function toNumber(value: unknown): number | null {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
}

function cleanText(value: string | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/**
 * Diet tags from OFF labels and ingredient analysis. A tag is set only when the
 * product clearly says so; "maybe", "unknown" or conflicting signals stay false.
 */
export function dietTagsFromOff(product: OffProduct): DietTags {
  const analysis = new Set(product.ingredients_analysis_tags ?? []);
  const labels = new Set(product.labels_tags ?? []);
  const allergens = new Set(product.allergens_tags ?? []);

  const containsMeat =
    analysis.has('en:non-vegetarian') || labels.has('en:non-vegetarian');
  const containsEgg = allergens.has('en:eggs');
  const containsMilk = allergens.has('en:milk');

  const veganClaim = labels.has('en:vegan') || analysis.has('en:vegan');
  const veganDenied =
    analysis.has('en:non-vegan') || containsMilk || containsEgg || containsMeat;
  const vegetarianClaim =
    veganClaim || labels.has('en:vegetarian') || analysis.has('en:vegetarian');
  // OFF "vegetarian" allows eggs; ours does not.
  const isVegetarian = vegetarianClaim && !containsMeat && !containsEgg;

  return {
    isVegetarian,
    isVegan: veganClaim && !veganDenied,
    isJain: labels.has('en:jain') && isVegetarian,
    containsEgg,
    containsMeat,
  };
}

/** Serving weight in g/ml from serving_quantity, or from text like "15 g" / "30 g (2 biscuits)". */
export function servingGrams(product: OffProduct): number | null {
  const unit = product.serving_quantity_unit?.toLowerCase();
  const quantity = toNumber(product.serving_quantity);
  if (quantity && quantity > 0 && (!unit || unit === 'g' || unit === 'ml')) {
    return quantity;
  }
  const match = /(\d+(?:[.,]\d+)?)\s*(g|ml)\b/i.exec(
    product.serving_size ?? '',
  );
  const parsed = match?.[1] ? Number(match[1].replace(',', '.')) : null;
  return parsed && parsed > 0 ? parsed : null;
}

/**
 * Turns an OFF product into a Food draft, or null when there is no name
 * or the core per-100 g values (kcal, protein, carbs, fat) are missing or implausible.
 */
export function parseOpenFoodFactsProduct(
  barcode: string,
  product: OffProduct,
): OffFoodDraft | null {
  const name =
    cleanText(product.product_name_en) ?? cleanText(product.product_name);
  const n = product.nutriments ?? {};

  const kj = toNumber(n['energy_100g']);
  const energyKcal =
    toNumber(n['energy-kcal_100g']) ?? (kj !== null ? kj / KJ_PER_KCAL : null);
  const proteinG = toNumber(n['proteins_100g']);
  const carbsG = toNumber(n['carbohydrates_100g']);
  const fatG = toNumber(n['fat_100g']);

  if (
    !name ||
    energyKcal === null ||
    proteinG === null ||
    carbsG === null ||
    fatG === null
  ) {
    return null;
  }
  if (energyKcal > 900 || proteinG + carbsG + fatG > 105) {
    return null;
  }

  const sodiumG = toNumber(n['sodium_100g']);
  const brand = cleanText(product.brands?.split(',')[0]);

  // Default is one serving, else grams (shown as 100 g). A whole pack is never the default.
  const servingUnits: OffFoodDraft['servingUnits'] = [];
  const pack = toNumber(product.product_quantity);
  const validPack = pack && pack > 0 && pack <= 5000 ? pack : null;
  const serving = servingGrams(product);
  const validServing =
    serving && (!validPack || serving <= validPack) ? serving : null;
  if (validServing) {
    servingUnits.push({
      name: 'serving',
      gramsPerUnit: validServing,
      isDefault: true,
    });
  }
  servingUnits.push({ name: 'g', gramsPerUnit: 1, isDefault: !validServing });
  if (validPack) {
    servingUnits.push({
      name: 'pack',
      gramsPerUnit: validPack,
      isDefault: false,
    });
  }
  const isLiquid =
    product.product_quantity_unit?.toLowerCase() === 'ml' ||
    /\d\s*(ml|l)\b/i.test(product.quantity ?? '');
  if (isLiquid) {
    // Approximates 1 ml as 1 g; fine for most drinks.
    servingUnits.push({ name: 'ml', gramsPerUnit: 1, isDefault: false });
  }

  return {
    nameEn: name.slice(0, 200),
    brand: brand ? brand.slice(0, 120) : null,
    barcode,
    dietTags: dietTagsFromOff(product),
    nutrients: {
      energyKcal: Math.round(energyKcal * 10) / 10,
      proteinG,
      carbsG,
      fatG,
      fiberG: toNumber(n['fiber_100g']),
      sugarG: toNumber(n['sugars_100g']),
      sodiumMg: sodiumG !== null ? Math.round(sodiumG * 1000) : null,
    },
    servingUnits,
  };
}
