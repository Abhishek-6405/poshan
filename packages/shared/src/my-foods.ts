import { z } from "zod";
import { FOOD_ICONS } from "./food-icons";

export const MyFoodInputSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    iconId: z.enum(FOOD_ICONS),
    servingName: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .refine((value) => value !== "g", "Use a serving name other than g"),
    servingGrams: z.number().finite().positive().max(10000),
    energyKcal: z.number().finite().nonnegative(),
    proteinG: z.number().finite().nonnegative(),
    carbsG: z.number().finite().nonnegative(),
    fatG: z.number().finite().nonnegative(),
    fiberG: z.number().finite().nonnegative().optional(),
  })
  .superRefine((value, context) => {
    if ((value.energyKcal * 100) / value.servingGrams > 900)
      context.addIssue({
        code: "custom",
        path: ["energyKcal"],
        message: "Maximum 900 kcal per 100 g",
      });
    for (const key of ["proteinG", "carbsG", "fatG", "fiberG"] as const) {
      if ((value[key] ?? 0) > value.servingGrams)
        context.addIssue({
          code: "custom",
          path: [key],
          message: "Nutrients cannot exceed serving weight",
        });
    }
    if (value.proteinG + value.carbsG + value.fatG > value.servingGrams)
      context.addIssue({
        code: "custom",
        path: ["proteinG"],
        message: "Macros cannot exceed serving weight",
      });
  });
export type MyFoodInput = z.infer<typeof MyFoodInputSchema>;

export function hasEnergyMismatch(value: {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}): boolean {
  const calculated = 4 * value.proteinG + 4 * value.carbsG + 9 * value.fatG;
  return (
    Math.abs(value.energyKcal - calculated) >
    Math.max(value.energyKcal, calculated) * 0.15
  );
}

export function myFoodPer100g(value: MyFoodInput) {
  const factor = 100 / value.servingGrams;
  return {
    energyKcal: value.energyKcal * factor,
    proteinG: value.proteinG * factor,
    carbsG: value.carbsG * factor,
    fatG: value.fatG * factor,
    fiberG: value.fiberG === undefined ? null : value.fiberG * factor,
  };
}
