import type { Prisma } from '@prisma/client';
import {
  matchesDiet,
  hasCompleteFoodMacros,
  katoriGrams,
  type KatoriSize,
  sortPortionUnits,
  type DietType,
  type FoodDetail,
  type FoodSummary,
  type ServingUnit,
} from '@poshan/shared';

/** Include clause for everything a food summary/detail needs, scoped to one user's favorites. */
export function foodInclude(userId: string) {
  return {
    nutrients: true,
    servingUnits: true,
    favorites: { where: { userId }, select: { id: true } },
  } satisfies Prisma.FoodInclude;
}

export type FoodRow = Prisma.FoodGetPayload<{
  include: {
    nutrients: true;
    servingUnits: true;
    favorites: { select: { id: true } };
  };
}>;

function toServingUnits(
  row: FoodRow,
  size: KatoriSize = 'MEDIUM',
): ServingUnit[] {
  return sortPortionUnits(
    row.servingUnits.map((u) => ({
      id: u.id,
      name: u.name,
      gramsPerUnit:
        u.name === 'katori' && !row.ownerId
          ? katoriGrams(u.gramsPerUnit, size)
          : u.gramsPerUnit,
      isDefault: u.isDefault,
    })),
  );
}

export function toFoodSummary(
  row: FoodRow,
  dietType: DietType | null,
  size: KatoriSize = 'MEDIUM',
): FoodSummary {
  const units = toServingUnits(row, size);
  const dietTags = {
    isVegetarian: row.isVegetarian,
    isVegan: row.isVegan,
    isJain: row.isJain,
    containsEgg: row.containsEgg,
    containsMeat: row.containsMeat,
  };
  const n = row.nutrients;
  return {
    id: row.id,
    nameEn: row.nameEn,
    iconId: row.iconId,
    foodGroup: row.foodGroup,
    isMyFood: Boolean(row.ownerId),
    nameHi: row.nameHi,
    nameMr: row.nameMr,
    aliases: row.aliases,
    brand: row.brand,
    source: row.source,
    barcode: row.barcode,
    isVerified: row.isVerified,
    dataStatus: row.dataStatus,
    sourceName: row.sourceName,
    sourceCode: row.sourceCode,
    reviewNote: row.reviewNote,
    isIndian: row.isIndian,
    dietTags,
    matchesDiet: dietType ? matchesDiet(dietTags, dietType) : null,
    isFavorite: row.favorites.length > 0,
    // A whole pack is never offered as the default portion.
    defaultUnit:
      units.find((u) => u.isDefault && u.name !== 'pack') ??
      units.find((u) => u.name === 'g') ??
      units.find((u) => u.name !== 'pack') ??
      null,
    nutrientsPer100g: hasCompleteFoodMacros(n)
      ? {
          energyKcal: n.energyKcal,
          proteinG: n.proteinG,
          carbsG: n.carbsG,
          fatG: n.fatG,
          fiberG: n.fiberG,
          sugarG: n.sugarG,
          sodiumMg: n.sodiumMg,
        }
      : null,
  };
}

export function toFoodDetail(
  row: FoodRow,
  dietType: DietType | null,
  size: KatoriSize = 'MEDIUM',
): FoodDetail {
  return {
    ...toFoodSummary(row, dietType, size),
    servingUnits: toServingUnits(row, size),
  };
}
