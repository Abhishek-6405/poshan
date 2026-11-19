import type { MealLogItem as MealLogItemRow, Prisma } from '@prisma/client';
import {
  roundSnapshotForDisplay,
  sumSnapshots,
  type MealLog,
  type MealType,
  type NutritionSnapshot,
} from '@poshan/shared';
import { fromDbDate } from '../../common/local-date';

export const mealInclude = {
  items: {
    orderBy: { createdAt: 'asc' },
    include: { food: { select: { nameHi: true, nameMr: true } } },
  },
} satisfies Prisma.MealLogInclude;

type IncludedMealRow = Prisma.MealLogGetPayload<{
  include: typeof mealInclude;
}>;
export type MealRow = Omit<IncludedMealRow, 'items'> & {
  items: (MealLogItemRow & {
    food?: { nameHi: string | null; nameMr: string | null } | null;
  })[];
};

/** The exact nutrition saved on a logged item. */
export function itemSnapshot(item: MealLogItemRow): NutritionSnapshot {
  return {
    grams: item.gramsTotal,
    energyKcal: item.energyKcal,
    proteinG: item.proteinG,
    carbsG: item.carbsG,
    fatG: item.fatG,
  };
}

export function mealTotals(row: MealRow): NutritionSnapshot {
  return sumSnapshots(row.items.map(itemSnapshot));
}

export function toMealDto(row: MealRow): MealLog {
  return {
    id: row.id,
    mealType: row.mealType as MealType,
    loggedAt: row.loggedAt.toISOString(),
    localDate: fromDbDate(row.localDate),
    isBackfilled: row.isBackfilled,
    notes: row.notes,
    items: row.items.map((item) => ({
      id: item.id,
      foodId: item.foodId,
      recipeId: item.recipeId,
      name: item.nameSnapshot,
      iconId: item.iconSnapshot,
      isQuickAdd: item.isQuickAdd,
      nameHi: item.food?.nameHi,
      nameMr: item.food?.nameMr,
      quantity: item.quantity,
      unitName: item.unitName,
      nutrition: roundSnapshotForDisplay(itemSnapshot(item)),
    })),
    totals: roundSnapshotForDisplay(mealTotals(row)),
  };
}
