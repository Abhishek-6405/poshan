import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  EMPTY_SNAPSHOT,
  hasCompleteFoodMacros,
  katoriGrams,
  MIN_SEARCH_SCORE,
  recipeNutrition,
  roundSnapshotForDisplay,
  scoreText,
  snapshotForPortion,
  type CreateRecipeRequest,
  type NutritionSnapshot,
  type Recipe,
  type RecipeIngredientInput,
  type RecipeResponse,
  type RecipesListResponse,
  type RecipeSummary,
  type UpdateRecipeRequest,
} from '@poshan/shared';
import {
  activeFestival,
  FestivalModeSchema,
  festivalAllows,
  localDateOf,
} from '@poshan/shared';
import { gramsPerUnitFor } from '../../common/local-date';
import { getKatoriSize } from '../../common/katori-preference';
import { PrismaService } from '../../prisma/prisma.service';

const recipeInclude = {
  ingredients: {
    orderBy: { createdAt: 'asc' },
    include: { food: { include: { nutrients: true } } },
  },
} satisfies Prisma.RecipeInclude;

type RecipeRow = Prisma.RecipeGetPayload<{ include: typeof recipeInclude }>;

type IngredientRowInput = {
  foodId: string;
  quantity: number;
  unitName: string;
  gramsTotal: number;
};

/** Exact nutrition of one ingredient from its food's current per-100 g values. */
function ingredientSnapshot(
  row: RecipeRow['ingredients'][number],
): NutritionSnapshot {
  const n = row.food.nutrients;
  if (n && !hasCompleteFoodMacros(n)) {
    throw new BadRequestException(
      `${row.food.nameEn} has incomplete nutrition data`,
    );
  }
  return n
    ? snapshotForPortion(n, row.gramsTotal, 1)
    : { ...EMPTY_SNAPSHOT, grams: row.gramsTotal };
}

function exactNutrition(row: RecipeRow) {
  return recipeNutrition(row.ingredients.map(ingredientSnapshot), row.servings);
}

function toRecipeDto(row: RecipeRow): Recipe {
  const { total, perServing } = exactNutrition(row);
  return {
    id: row.id,
    name: row.name,
    servings: row.servings,
    notes: row.notes,
    ingredients: row.ingredients.map((i) => ({
      id: i.id,
      foodId: i.foodId,
      foodName: i.food.nameEn,
      isVerified: i.food.isVerified,
      quantity: i.quantity,
      unitName: i.unitName,
      nutrition: roundSnapshotForDisplay(ingredientSnapshot(i)),
    })),
    total: roundSnapshotForDisplay(total),
    perServing: roundSnapshotForDisplay(perServing),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class RecipesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<RecipesListResponse> {
    const rows = await this.prisma.recipe.findMany({
      where: { userId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      include: recipeInclude,
    });
    return { recipes: rows.map(toRecipeDto) };
  }

  async get(userId: string, id: string): Promise<RecipeResponse> {
    return { recipe: toRecipeDto(await this.findOwned(userId, id)) };
  }

  async create(
    userId: string,
    input: CreateRecipeRequest,
  ): Promise<RecipeResponse> {
    const ingredients = await this.resolveIngredients(
      input.ingredients,
      userId,
    );
    const row = await this.prisma.recipe.create({
      data: {
        userId,
        name: input.name,
        servings: input.servings,
        notes: input.notes ?? null,
        ingredients: { create: ingredients },
      },
      include: recipeInclude,
    });
    return { recipe: toRecipeDto(row) };
  }

  async update(
    userId: string,
    id: string,
    input: UpdateRecipeRequest,
  ): Promise<RecipeResponse> {
    await this.findOwned(userId, id);
    const ingredients = input.ingredients
      ? await this.resolveIngredients(input.ingredients, userId)
      : null;

    const row = await this.prisma.$transaction(async (tx) => {
      if (ingredients) {
        await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
        await tx.recipeIngredient.createMany({
          data: ingredients.map((i) => ({ ...i, recipeId: id })),
        });
      }
      return tx.recipe.update({
        where: { id },
        data: {
          name: input.name,
          servings: input.servings,
          notes: input.notes,
        },
        include: recipeInclude,
      });
    });
    return { recipe: toRecipeDto(row) };
  }

  async remove(userId: string, id: string): Promise<{ ok: true }> {
    await this.findOwned(userId, id);
    await this.prisma.recipe.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return { ok: true };
  }

  /** The user's recipes whose name matches a search, shown as "My recipe". */
  async searchOwn(
    userId: string,
    query: string,
    limit = 5,
  ): Promise<RecipeSummary[]> {
    const rows = await this.prisma.recipe.findMany({
      where: { userId, deletedAt: null },
      include: recipeInclude,
    });
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
    });
    const parsedMode = FestivalModeSchema.safeParse(profile?.festivalMode);
    const mode = activeFestival(
      {
        festivalMode: parsedMode.success ? parsedMode.data : null,
        festivalStart:
          profile?.festivalStart?.toISOString().slice(0, 10) ?? null,
        festivalEnd: profile?.festivalEnd?.toISOString().slice(0, 10) ?? null,
      },
      localDateOf(new Date(), profile?.timezone ?? 'Asia/Kolkata'),
    );
    return rows
      .filter((row) =>
        row.ingredients.every((ingredient) =>
          festivalAllows(ingredient.food.festivalModes, mode),
        ),
      )
      .map((row) => ({ row, score: scoreText(query, row.name) }))
      .filter((entry) => entry.score >= MIN_SEARCH_SCORE)
      .sort((a, b) => b.score - a.score || a.row.name.localeCompare(b.row.name))
      .slice(0, limit)
      .map(({ row }) => ({
        id: row.id,
        name: row.name,
        servings: row.servings,
        perServing: roundSnapshotForDisplay(exactNutrition(row).perServing),
      }));
  }

  /** Name and exact per-serving nutrition, used when logging a recipe by servings. */
  async forLogging(
    userId: string,
    id: string,
    prisma: Pick<Prisma.TransactionClient, 'recipe'> = this.prisma,
  ): Promise<{ name: string; perServing: NutritionSnapshot }> {
    const row = await this.findOwned(userId, id, prisma);
    return { name: row.name, perServing: exactNutrition(row).perServing };
  }

  private async findOwned(
    userId: string,
    id: string,
    prisma: Pick<Prisma.TransactionClient, 'recipe'> = this.prisma,
  ): Promise<RecipeRow> {
    const row = await prisma.recipe.findFirst({
      where: { id, userId, deletedAt: null },
      include: recipeInclude,
    });
    if (!row) throw new NotFoundException('Recipe not found');
    return row;
  }

  private async resolveIngredients(
    inputs: RecipeIngredientInput[],
    userId: string,
  ): Promise<IngredientRowInput[]> {
    const size = await getKatoriSize(this.prisma, userId);
    const foods = await this.prisma.food.findMany({
      where: {
        id: { in: inputs.map((i) => i.foodId) },
        deletedAt: null,
        OR: [{ ownerId: null }, { ownerId: userId }],
      },
      include: { servingUnits: true },
    });
    const byId = new Map(foods.map((f) => [f.id, f]));
    return inputs.map((input) => {
      const food = byId.get(input.foodId);
      if (!food || (food.ownerId && food.ownerId !== userId))
        throw new NotFoundException('One of the ingredients was not found');
      const baseGrams = gramsPerUnitFor(food.servingUnits, input.unitName);
      const gramsPerUnit =
        baseGrams !== null && input.unitName === 'katori' && !food.ownerId
          ? katoriGrams(baseGrams, size)
          : baseGrams;
      if (gramsPerUnit === null) {
        throw new BadRequestException(
          `"${input.unitName}" is not a unit for ${food.nameEn}`,
        );
      }
      return {
        foodId: food.id,
        quantity: input.quantity,
        unitName: input.unitName,
        gramsTotal: input.quantity * gramsPerUnit,
      };
    });
  }
}
