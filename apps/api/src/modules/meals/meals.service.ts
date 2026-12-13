import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { MealWriteOperation, Prisma } from '@prisma/client';
import {
  daysBetween,
  foodIcon,
  hasCompleteFoodMacros,
  katoriGrams,
  localDateOf,
  remainingForDay,
  roundSnapshotForDisplay,
  scaleSnapshot,
  snapshotForPortion,
  sumSnapshots,
  type CreateMealRequest,
  type DaySummary,
  type LogAgainRequest,
  type MacroAmounts,
  type MealItemInput,
  type MealRangeQuery,
  type MealResponse,
  type MealsListResponse,
  type NutritionSnapshot,
  type ParseMealTextResponse,
  type UpdateMealRequest,
} from '@poshan/shared';
import { hashMealWrite, type MealWriteHeaders, type MealWriteInput } from './meal-write-request';
import { fromDbDate, gramsPerUnitFor, toDbDate } from '../../common/local-date';
import { getUserTimezone } from '../../common/user-timezone';
import { getKatoriSize } from '../../common/katori-preference';
import { PrismaService } from '../../prisma/prisma.service';
import { EngagementService } from '../engagement/engagement.service';
import { RecipesService } from '../recipes/recipes.service';
import {
  itemSnapshot,
  mealInclude,
  mealTotals,
  toMealDto,
} from './meals.mappers';
import {
  MEAL_TEXT_PARSER,
  type MealTextParser,
} from './parser/meal-text-parser.interface';

const MAX_RANGE_DAYS = 92;

type ItemData = {
  foodId: string | null;
  recipeId: string | null;
  nameSnapshot: string;
  iconSnapshot?: string | null;
  isQuickAdd?: boolean;
  quantity: number;
  unitName: string;
  gramsTotal: number;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

function itemData(
  base: Pick<
    ItemData,
    'foodId' | 'recipeId' | 'nameSnapshot' | 'quantity' | 'unitName'
  >,
  snap: NutritionSnapshot,
): ItemData {
  return {
    ...base,
    gramsTotal: snap.grams,
    energyKcal: snap.energyKcal,
    proteinG: snap.proteinG,
    carbsG: snap.carbsG,
    fatG: snap.fatG,
  };
}

@Injectable()
export class MealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recipes: RecipesService,
    @Inject(MEAL_TEXT_PARSER) private readonly parser: MealTextParser,
    private readonly engagement: EngagementService,
  ) {}

  async create(
    userId: string,
    input: CreateMealRequest,
  ): Promise<MealResponse> {
    const timezone = await getUserTimezone(this.prisma, userId);
    const now = new Date();
    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : now;
    const localDate = localDateOf(loggedAt, timezone);
    const isBackfilled = this.backfillState(localDate, localDateOf(now, timezone));
    const data = await this.createData(userId, input, loggedAt, localDate, isBackfilled);
    const row = await this.prisma.mealLog.create({ data, include: mealInclude });
    return this.finishWrite(userId, row, localDate, isBackfilled, now);
  }

  async writeKeyed(
    userId: string,
    input: MealWriteInput,
    headers: MealWriteHeaders,
  ): Promise<{ status: 'created' | 'replayed'; body: MealResponse }> {
    const loggedAt = new Date(input.body.loggedAt ?? NaN);
    if (!Number.isFinite(loggedAt.getTime()))
      throw new BadRequestException('Keyed meal writes require an explicit loggedAt');

    const now = new Date();
    const identity = { userId, key: headers.key };
    const where = { userId_key: identity };
    const requestHash = hashMealWrite(input, headers.intendedDay);
    const existing = await this.prisma.mealWriteOperation.findUnique({ where });
    if (existing)
      return this.replayWrite(userId, existing, input.operation, requestHash);

    const committed = await this.prisma.$transaction(async (tx) => {
      const timezone = await getUserTimezone(tx, userId);
      const localDate = localDateOf(loggedAt, timezone);
      // The claim has no mealId, so only the composite key can collide here.
      const claim = await tx.mealWriteOperation.createMany({
        data: { ...identity, operation: input.operation, requestHash, localDate: toDbDate(localDate) },
        skipDuplicates: true,
      });
      if (claim.count === 0) return null;

      if (headers.intendedDay !== undefined && headers.intendedDay !== localDate)
        throw new ConflictException({
          code: 'MEAL_LOGGING_DATE_CHANGED',
          message: 'The logging date changed. Review the intended day before submitting again.',
        });
      const isBackfilled = this.backfillState(localDate, localDateOf(now, timezone));
      const data = input.operation === 'CREATE'
        ? await this.createData(userId, input.body, loggedAt, localDate, isBackfilled, tx)
        : this.copyData(
          userId, input.body, await this.findOwned(userId, input.body.sourceMealLogId, tx),
          loggedAt, localDate, isBackfilled,
        );
      const row = await tx.mealLog.create({ data, include: mealInclude });
      await tx.mealWriteOperation.update({ where, data: { mealId: row.id } });
      return { row, localDate, isBackfilled };
    }, { isolationLevel: 'ReadCommitted' });

    if (!committed) {
      const winner = await this.prisma.mealWriteOperation.findUnique({ where });
      if (!winner) throw new ServiceUnavailableException('Meal write could not be confirmed. Try the same request again.');
      return this.replayWrite(userId, winner, input.operation, requestHash);
    }
    return {
      status: 'created',
      body: await this.finishWrite(userId, committed.row, committed.localDate, committed.isBackfilled, now),
    };
  }

  private async replayWrite(
    userId: string,
    receipt: MealWriteOperation,
    operation: MealWriteInput['operation'],
    requestHash: string,
  ): Promise<{ status: 'replayed'; body: MealResponse }> {
    if (receipt.operation !== operation || receipt.requestHash !== requestHash)
      throw new ConflictException({
        code: 'MEAL_IDEMPOTENCY_CONFLICT',
        message: 'This operation key is already associated with a different meal request.',
      });
    const day = await this.getDay(userId, fromDbDate(receipt.localDate));
    return {
      status: 'replayed',
      body: { day, meal: day.meals.find((meal) => meal.id === receipt.mealId) ?? null },
    };
  }

  private async finishWrite(
    userId: string,
    row: Prisma.MealLogGetPayload<{ include: typeof mealInclude }>,
    localDate: string,
    isBackfilled: boolean,
    now: Date,
  ): Promise<MealResponse> {
    return {
      meal: toMealDto(row),
      day: await this.getDay(userId, localDate),
      rewards: isBackfilled ? undefined : await this.engagement.recordActivity(userId, localDate, now),
    };
  }

  private async createData(
    userId: string,
    input: CreateMealRequest,
    loggedAt: Date,
    localDate: string,
    isBackfilled: boolean,
    prisma: Pick<Prisma.TransactionClient, 'food' | 'recipe' | 'userProfile'> = this.prisma,
  ): Promise<Prisma.MealLogUncheckedCreateInput> {
    const items = await this.buildItems(userId, input.items, prisma);
    if (input.cookingOilGrams) {
      items.push(itemData(
        {
          foodId: null,
          recipeId: null,
          nameSnapshot: 'Cooking oil / ghee',
          quantity: input.cookingOilGrams,
          unitName: 'g',
        },
        {
          grams: input.cookingOilGrams,
          energyKcal: input.cookingOilGrams * 9,
          proteinG: 0,
          carbsG: 0,
          fatG: input.cookingOilGrams,
        },
      ));
    }
    return {
      userId,
      mealType: input.mealType,
      loggedAt,
      localDate: toDbDate(localDate),
      isBackfilled,
      notes: input.notes ?? null,
      items: { create: items },
    };
  }

  /** Marks a day as incomplete ("I forgot to log something") so the metabolism engine skips it. */
  async setDayStatus(
    userId: string,
    date: string,
    incomplete: boolean,
  ): Promise<DaySummary> {
    await this.prisma.dayStatus.upsert({
      where: { userId_localDate: { userId, localDate: toDbDate(date) } },
      update: { isIncomplete: incomplete },
      create: { userId, localDate: toDbDate(date), isIncomplete: incomplete },
    });
    return this.getDay(userId, date);
  }

  async getDay(userId: string, date: string): Promise<DaySummary> {
    const timezone = await getUserTimezone(this.prisma, userId);
    const [rows, targetRow, status] = await Promise.all([
      this.prisma.mealLog.findMany({
        where: { userId, localDate: toDbDate(date), deletedAt: null },
        orderBy: { loggedAt: 'asc' },
        include: mealInclude,
      }),
      this.targetFor(userId, date),
      this.prisma.dayStatus.findUnique({
        where: { userId_localDate: { userId, localDate: toDbDate(date) } },
        select: { isIncomplete: true },
      }),
    ]);

    const totals = sumSnapshots(rows.map(mealTotals));
    const targets: MacroAmounts | null = targetRow
      ? {
          caloriesKcal: targetRow.caloriesKcal,
          proteinG: targetRow.proteinG,
          carbsG: targetRow.carbsG,
          fatG: targetRow.fatG,
        }
      : null;
    return {
      date,
      timezone,
      meals: rows.map(toMealDto),
      totals: roundSnapshotForDisplay(totals),
      targets,
      remaining: targets ? remainingForDay(targets, totals) : null,
      incomplete: status?.isIncomplete ?? false,
    };
  }

  async list(
    userId: string,
    query: MealRangeQuery,
  ): Promise<MealsListResponse> {
    if (daysBetween(query.from, query.to) > MAX_RANGE_DAYS) {
      throw new BadRequestException(
        `Please ask for at most ${MAX_RANGE_DAYS} days at a time`,
      );
    }
    const rows = await this.prisma.mealLog.findMany({
      where: {
        userId,
        deletedAt: null,
        localDate: { gte: toDbDate(query.from), lte: toDbDate(query.to) },
      },
      orderBy: { loggedAt: 'desc' },
      include: mealInclude,
    });
    return { meals: rows.map(toMealDto) };
  }

  async update(
    userId: string,
    id: string,
    input: UpdateMealRequest,
  ): Promise<MealResponse> {
    const meal = await this.findOwned(userId, id);
    const byId = new Map(meal.items.map((i) => [i.id, i]));
    for (const itemId of [
      ...(input.items ?? []).map((i) => i.id),
      ...(input.removeItemIds ?? []),
    ]) {
      if (!byId.has(itemId))
        throw new NotFoundException('Item not found in this meal');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const change of input.items ?? []) {
        const item = byId.get(change.id)!;
        // Rescale the saved snapshot, never the current food values.
        const snap = scaleSnapshot(
          itemSnapshot(item),
          change.quantity / item.quantity,
        );
        await tx.mealLogItem.update({
          where: { id: item.id },
          data: {
            quantity: change.quantity,
            gramsTotal: snap.grams,
            energyKcal: snap.energyKcal,
            proteinG: snap.proteinG,
            carbsG: snap.carbsG,
            fatG: snap.fatG,
          },
        });
      }
      if (input.removeItemIds?.length) {
        await tx.mealLogItem.deleteMany({
          where: { mealLogId: id, id: { in: input.removeItemIds } },
        });
      }
      const left = await tx.mealLogItem.count({ where: { mealLogId: id } });
      await tx.mealLog.update({
        where: { id },
        data: {
          mealType: input.mealType,
          deletedAt: left === 0 ? new Date() : undefined,
        },
      });
    });

    const updated = await this.prisma.mealLog.findUnique({
      where: { id },
      include: mealInclude,
    });
    const date = fromDbDate(meal.localDate);
    const stillThere = updated && !updated.deletedAt;
    const day = await this.getDay(userId, date);
    const now = new Date();
    return {
      meal: stillThere ? toMealDto(updated) : null,
      day,
      rewards:
        stillThere && !meal.isBackfilled && date === localDateOf(now, day.timezone)
          ? await this.engagement.recordActivity(userId, date, now)
          : undefined,
    };
  }

  async remove(userId: string, id: string): Promise<MealResponse> {
    const meal = await this.findOwned(userId, id);
    await this.prisma.mealLog.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    return {
      meal: null,
      day: await this.getDay(userId, fromDbDate(meal.localDate)),
    };
  }

  /** Copies an old meal exactly as it was logged (its saved snapshot, not today's food values). */
  async logAgain(
    userId: string,
    input: LogAgainRequest,
  ): Promise<MealResponse> {
    const source = await this.findOwned(userId, input.sourceMealLogId);
    const timezone = await getUserTimezone(this.prisma, userId);
    const now = new Date();
    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : now;
    const localDate = localDateOf(loggedAt, timezone);
    const isBackfilled = this.backfillState(localDate, localDateOf(now, timezone));

    const data = this.copyData(userId, input, source, loggedAt, localDate, isBackfilled);
    const row = await this.prisma.mealLog.create({ data, include: mealInclude });
    return this.finishWrite(userId, row, localDate, isBackfilled, now);
  }

  private copyData(
    userId: string,
    input: LogAgainRequest,
    source: Prisma.MealLogGetPayload<{ include: typeof mealInclude }>,
    loggedAt: Date,
    localDate: string,
    isBackfilled: boolean,
  ): Prisma.MealLogUncheckedCreateInput {
    return {
      userId,
      mealType: input.mealType ?? source.mealType,
      loggedAt,
      localDate: toDbDate(localDate),
      isBackfilled,
      notes: source.notes,
      items: {
        create: source.items.map((item) => ({
          ...itemData(
            {
              foodId: item.foodId,
              recipeId: item.recipeId,
              nameSnapshot: item.nameSnapshot,
              quantity: item.quantity,
              unitName: item.unitName,
            },
            itemSnapshot(item),
          ),
          iconSnapshot: item.iconSnapshot,
          isQuickAdd: item.isQuickAdd,
        })),
      },
    };
  }

  async parseText(
    userId: string,
    text: string,
  ): Promise<ParseMealTextResponse> {
    return { suggestions: await this.parser.parse(userId, text) };
  }

  private async findOwned(
    userId: string, id: string,
    prisma: Pick<Prisma.TransactionClient, 'mealLog'> = this.prisma,
  ) {
    const meal = await prisma.mealLog.findFirst({
      where: { id, userId, deletedAt: null },
      include: mealInclude,
    });
    if (!meal) throw new NotFoundException('Meal not found');
    return meal;
  }

  /**
   * Whether a meal lands on a past local day. The server decides from the
   * user's timezone; the flag is never trusted from the client. Future days
   * are refused so logging cannot be rewarded before it happens.
   */
  private backfillState(localDate: string, today: string): boolean {
    if (localDate > today)
      throw new BadRequestException(
        'Meals can be logged for today or earlier.',
      );
    return localDate < today;
  }

  /** This week's target, or the earliest one for days before the first target existed. */
  private async targetFor(userId: string, date: string) {
    return (
      (await this.prisma.macroTarget.findFirst({
        where: { userId, weekStartDate: { lte: toDbDate(date) } },
        orderBy: { weekStartDate: 'desc' },
      })) ??
      (await this.prisma.macroTarget.findFirst({
        where: { userId },
        orderBy: { weekStartDate: 'asc' },
      }))
    );
  }

  private async buildItems(
    userId: string,
    inputs: MealItemInput[],
    prisma: Pick<Prisma.TransactionClient, 'food' | 'recipe' | 'userProfile'>,
  ): Promise<ItemData[]> {
    const size = await getKatoriSize(prisma, userId);
    const foodIds = inputs.flatMap((i) => ('foodId' in i ? [i.foodId] : []));
    const foods = foodIds.length
      ? await prisma.food.findMany({
          where: {
            id: { in: foodIds },
            deletedAt: null,
            OR: [{ ownerId: null }, { ownerId: userId }],
          },
          include: { nutrients: true, servingUnits: true },
        })
      : [];
    const byId = new Map(foods.map((f) => [f.id, f]));

    const items: ItemData[] = [];
    for (const input of inputs) {
      if ('quickAdd' in input) {
        items.push({
          foodId: null,
          recipeId: null,
          nameSnapshot: input.name || 'Quick add',
          isQuickAdd: true,
          quantity: 1,
          unitName: 'serving',
          gramsTotal: 0,
          energyKcal: input.energyKcal,
          proteinG: input.proteinG,
          carbsG: input.carbsG,
          fatG: input.fatG,
        });
        continue;
      }
      if ('recipeId' in input) {
        const recipe = await this.recipes.forLogging(userId, input.recipeId, prisma);
        items.push(
          itemData(
            {
              foodId: null,
              recipeId: input.recipeId,
              nameSnapshot: recipe.name,
              quantity: input.servings,
              unitName: 'serving',
            },
            scaleSnapshot(recipe.perServing, input.servings),
          ),
        );
        continue;
      }
      const food = byId.get(input.foodId);
      if (!food || (food.ownerId && food.ownerId !== userId))
        throw new NotFoundException('Food not found');
      if (!hasCompleteFoodMacros(food.nutrients))
        throw new BadRequestException(
          `${food.nameEn} has incomplete nutrition data and cannot be logged yet`,
        );
      const baseGrams = gramsPerUnitFor(food.servingUnits, input.unitName);
      let gramsPerUnit =
        baseGrams !== null && input.unitName === 'katori' && !food.ownerId
          ? katoriGrams(baseGrams, size)
          : baseGrams;
      if (input.unitName === 'glass' && input.glassSizeMl !== undefined) {
        const baseGlass =
          gramsPerUnitFor(food.servingUnits, 'glass') ??
          gramsPerUnitFor(food.servingUnits, 'ml') ??
          250;
        gramsPerUnit = (baseGlass * input.glassSizeMl) / 250;
      }
      if (gramsPerUnit === null) {
        throw new BadRequestException(
          `"${input.unitName}" is not a unit for ${food.nameEn}`,
        );
      }
      const snapshot = snapshotForPortion(
        food.nutrients,
        input.quantity,
        gramsPerUnit,
      );
      if ('addedFatGrams' in input && input.addedFatGrams) {
        snapshot.grams += input.addedFatGrams;
        snapshot.energyKcal += input.addedFatGrams * 9;
        snapshot.fatG += input.addedFatGrams;
      }
      items.push({
        ...itemData(
          {
            foodId: food.id,
            recipeId: null,
            nameSnapshot: food.brand
              ? `${food.nameEn} (${food.brand})`
              : food.nameEn,
            quantity: input.quantity,
            unitName: input.unitName,
          },
          snapshot,
        ),
        iconSnapshot: foodIcon(food),
      });
    }
    return items;
  }
}
