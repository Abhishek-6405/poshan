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
  items: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.MealLogInclude;

export type MealRow = Prisma.MealLogGetPayload<{ include: typeof mealInclude }>;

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
    notes: row.notes,
    items: row.items.map((item) => ({
      id: item.id,
      foodId: item.foodId,
      recipeId: item.recipeId,
      name: item.nameSnapshot,
      quantity: item.quantity,
      unitName: item.unitName,
      nutrition: roundSnapshotForDisplay(itemSnapshot(item)),
    })),
    totals: roundSnapshotForDisplay(mealTotals(row)),
  };
}
