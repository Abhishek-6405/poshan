/**
 * Home recipes: ingredients + servings, logged later by servings.
 */

import { z } from "zod";
import {
  NutritionSnapshotSchema,
  scaleSnapshot,
  sumSnapshots,
  type NutritionSnapshot,
} from "./nutrition";

export const RecipeIngredientInputSchema = z.object({
  foodId: z.string().uuid("Invalid food id"),
  quantity: z.number().positive("Quantity must be above zero").max(10000),
  unitName: z.string().trim().min(1).max(40),
});
export type RecipeIngredientInput = z.infer<typeof RecipeIngredientInputSchema>;

const RecipeFieldsSchema = z.object({
  name: z.string().trim().min(1, "Give your recipe a name").max(80),
  servings: z.number().positive("Servings must be above zero").max(100),
  notes: z.string().trim().max(500).optional(),
  ingredients: z
    .array(RecipeIngredientInputSchema)
    .min(1, "Add at least one ingredient")
    .max(50),
});

export const CreateRecipeRequestSchema = RecipeFieldsSchema;
export type CreateRecipeRequest = z.infer<typeof CreateRecipeRequestSchema>;

export const UpdateRecipeRequestSchema = RecipeFieldsSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  "Nothing to update",
);
export type UpdateRecipeRequest = z.infer<typeof UpdateRecipeRequestSchema>;

export const RecipeIngredientSchema = z.object({
  id: z.string(),
  foodId: z.string().uuid(),
  foodName: z.string(),
  isVerified: z.boolean(),
  quantity: z.number(),
  unitName: z.string(),
  nutrition: NutritionSnapshotSchema,
});
export type RecipeIngredient = z.infer<typeof RecipeIngredientSchema>;

export const RecipeSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  servings: z.number(),
  notes: z.string().nullable(),
  ingredients: z.array(RecipeIngredientSchema),
  total: NutritionSnapshotSchema,
  perServing: NutritionSnapshotSchema,
  updatedAt: z.string(),
});
export type Recipe = z.infer<typeof RecipeSchema>;

/** Compact form used in food search results ("My recipe"). */
export const RecipeSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  servings: z.number(),
  perServing: NutritionSnapshotSchema,
});
export type RecipeSummary = z.infer<typeof RecipeSummarySchema>;

export const RecipeResponseSchema = z.object({ recipe: RecipeSchema });
export type RecipeResponse = z.infer<typeof RecipeResponseSchema>;

export const RecipesListResponseSchema = z.object({ recipes: z.array(RecipeSchema) });
export type RecipesListResponse = z.infer<typeof RecipesListResponseSchema>;

/** Whole-recipe and per-serving nutrition from exact ingredient snapshots. */
export function recipeNutrition(
  ingredients: NutritionSnapshot[],
  servings: number,
): { total: NutritionSnapshot; perServing: NutritionSnapshot } {
  const total = sumSnapshots(ingredients);
  const perServing = scaleSnapshot(total, servings > 0 ? 1 / servings : 0);
  return { total, perServing };
}
