import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import {
  WORLD_RULES,
  adventureReturn,
  canPurchase,
  localDateOf,
  matchesDiet,
  puzzleOrdinal,
  questProgress,
  QuestMetricSchema,
  RoomSlotSchema,
  type QuestFacts,
  type WorldState,
} from '@poshan/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { fromDbDate, gramsPerUnitFor, toDbDate } from '../../common/local-date';
import { getUserTimezone } from '../../common/user-timezone';

export type WorldTx = Prisma.TransactionClient;
const RecipeUnlockSchema = z.object({
  name: z.string(),
  servings: z.number().positive(),
  ingredients: z.array(
    z.object({
      slug: z.string(),
      quantity: z.number().positive(),
      unitName: z.string(),
    }),
  ),
});

@Injectable()
export class WorldService {
  constructor(private readonly prisma: PrismaService) {}

  async context(userId: string, now = new Date()) {
    const timezone = await getUserTimezone(this.prisma, userId);
    return { timezone, now, date: localDateOf(now, timezone) };
  }

  // Serialize a user's earns and spends, including requests from multiple server processes.
  async withUser<T>(
    userId: string,
    work: (tx: WorldTx) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        const users = await tx.$queryRaw<
          { id: string }[]
        >`SELECT "id" FROM "User" WHERE "id"=${userId} AND "deletedAt" IS NULL FOR UPDATE`;
        if (!users.length) throw new NotFoundException('User not found');
        return work(tx);
      },
      { timeout: 15000 },
    );
  }

  async balance(tx: WorldTx, userId: string): Promise<number> {
    return (
      (
        await tx.coinLedger.aggregate({
          where: { userId },
          _sum: { amount: true },
        })
      )._sum.amount ?? 0
    );
  }

  async earn(
    tx: WorldTx,
    userId: string,
    date: string,
    eventKey: string,
    amount: number,
    reason: string,
    xpEarned = 0,
  ) {
    const exists = await tx.coinLedger.findUnique({
      where: { userId_eventKey: { userId, eventKey } },
    });
    if (exists) return false;
    await tx.coinLedger.create({
      data: {
        userId,
        localDate: toDbDate(date),
        eventKey,
        amount,
        reason,
        xpEarned,
      },
    });
    return true;
  }

  async sync(userId: string, now = new Date()) {
    const { date, timezone } = await this.context(userId, now);
    await this.withUser(userId, async (tx) => {
      const profile = await tx.userProfile.findUnique({ where: { userId } });
      const diet = profile?.dietType ?? 'NON_VEGETARIAN';
      const meals = await tx.mealLog.findMany({
        where: {
          userId,
          localDate: toDbDate(date),
          deletedAt: null,
          isBackfilled: false,
          loggedAt: { lte: now },
        },
        include: {
          items: {
            include: {
              food: true,
              recipe: { include: { ingredients: { include: { food: true } } } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      });
      const nonempty = meals.filter((meal) => meal.items.length > 0);
      let awarded = await tx.coinLedger.count({
        where: { userId, localDate: toDbDate(date), reason: 'MEAL' },
      });
      for (const meal of nonempty) {
        if (awarded >= WORLD_RULES.mealDailyCap) break;
        if (
          await this.earn(
            tx,
            userId,
            date,
            `meal:${meal.id}`,
            WORLD_RULES.mealCoins,
            'MEAL',
          )
        )
          awarded++;
      }
      const target = await tx.macroTarget.findFirst({
        where: { userId, weekStartDate: { lte: toDbDate(date) } },
        orderBy: { weekStartDate: 'desc' },
      });
      const pool = (
        await tx.quest.findMany({
          where: { type: 'DAILY', code: { startsWith: 'daily-' } },
          orderBy: { code: 'asc' },
        })
      ).filter((quest) => quest.dietTypes.includes(diet));
      if (pool.length < 3)
        throw new BadRequestException('Please run the world seed first');
      const first = pool.find((quest) => quest.metric === 'MEALS')!;
      const rest = pool.filter((quest) => quest.id !== first.id);
      const rotation = puzzleOrdinal(now, timezone, rest.length);
      const chosen = [
        first,
        rest[rotation],
        rest[(rotation + 2) % rest.length],
      ];
      const assigned = await tx.userQuest.findMany({
        where: { userId, periodKey: date },
        select: { questId: true },
      });
      for (const quest of chosen) {
        if (assigned.length >= 3) break;
        if (assigned.some((row) => row.questId === quest.id)) continue;
        await tx.userQuest.upsert({
          where: {
            userId_questId_periodKey: {
              userId,
              questId: quest.id,
              periodKey: date,
            },
          },
          update: {},
          create: {
            userId,
            questId: quest.id,
            periodKey: date,
            target:
              quest.metric === 'PROTEIN'
                ? (target?.proteinG ?? quest.target)
                : quest.target,
          },
        });
        assigned.push({ questId: quest.id });
      }
      const foods = nonempty
        .flatMap((meal) =>
          meal.items.flatMap((item) =>
            item.food
              ? [item.food]
              : (item.recipe?.ingredients.map(
                  (ingredient) => ingredient.food,
                ) ?? []),
          ),
        )
        .filter((food) => matchesDiet(food, diet));
      const colors = new Set(foods.flatMap((food) => food.vegetableColors));
      const water = await tx.waterLog.findMany({
        where: {
          userId,
          loggedAt: {
            gte: new Date(toDbDate(date).getTime() - 86400000),
            lte: now,
          },
        },
      });
      const facts: QuestFacts = {
        meals: nonempty.length,
        mainMeals: new Set(
          nonempty
            .filter((meal) =>
              ['BREAKFAST', 'LUNCH', 'DINNER'].includes(meal.mealType),
            )
            .map((meal) => meal.mealType),
        ).size,
        protein: nonempty.reduce(
          (sum, meal) =>
            sum +
            meal.items.reduce((subtotal, item) => subtotal + item.proteinG, 0),
          0,
        ),
        waterMl: water
          .filter((log) => localDateOf(log.loggedAt, timezone) === date)
          .reduce((sum, log) => sum + log.amountMl, 0),
        colors: colors.size,
        foods: new Set(foods.map((food) => food.id)).size,
      };
      const quests = await tx.userQuest.findMany({
        where: { userId, periodKey: date },
        include: { quest: true },
      });
      for (const row of quests) {
        const progress = row.completedAt
          ? row.target
          : questProgress(
              QuestMetricSchema.parse(row.quest.metric),
              row.target,
              facts,
            );
        const complete = progress >= row.target;
        if (complete)
          await this.earn(
            tx,
            userId,
            date,
            `quest:${row.id}`,
            row.quest.coinReward,
            'QUEST',
            row.quest.xpReward,
          );
        await tx.userQuest.update({
          where: { id: row.id },
          data: {
            progress,
            completedAt: complete ? (row.completedAt ?? now) : null,
          },
        });
      }
      const adventure = await tx.buddyAdventure.findFirst({
        where: { userId, collectedAt: null },
        orderBy: { startedAt: 'desc' },
      });
      if (adventure) {
        const mealCount = await tx.mealLog.count({
          where: {
            userId,
            deletedAt: null,
            createdAt: { gte: adventure.startedAt, lte: now },
            loggedAt: { gte: adventure.startedAt, lte: now },
            items: { some: {} },
          },
        });
        const reductions = Math.max(
          adventure.reductions,
          Math.min(WORLD_RULES.maxShortenings, mealCount),
        );
        await tx.buddyAdventure.update({
          where: { id: adventure.id },
          data: {
            reductions,
            returnsAt: adventureReturn(adventure.startedAt, reductions),
          },
        });
      }
    });
  }

  async state(userId: string): Promise<WorldState> {
    await this.sync(userId);
    const { date, now, timezone } = await this.context(userId);
    const [
      sum,
      mealRewards,
      games,
      quests,
      items,
      inventory,
      adventures,
      cards,
      puzzles,
    ] = await Promise.all([
      this.prisma.coinLedger.aggregate({
        where: { userId },
        _sum: { amount: true },
      }),
      this.prisma.coinLedger.count({
        where: { userId, localDate: toDbDate(date), reason: 'MEAL' },
      }),
      this.prisma.khelSession.count({
        where: {
          userId,
          localDate: toDbDate(date),
          completedAt: { not: null },
        },
      }),
      this.prisma.userQuest.findMany({
        where: { userId, periodKey: date },
        include: { quest: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.buddyShopItem.findMany({ orderBy: { price: 'asc' } }),
      this.prisma.buddyInventory.findMany({ where: { userId } }),
      this.prisma.buddyAdventure.findMany({
        where: { userId },
        include: { postcard: true },
        orderBy: { startedAt: 'desc' },
        take: 30,
      }),
      this.prisma.userSwapCard.findMany({
        where: { userId },
        include: { card: true },
      }),
      this.prisma.dailyPuzzle.findMany({ orderBy: { ordinal: 'asc' } }),
    ]);
    const latest = adventures[0];
    const ordinal = puzzleOrdinal(now, timezone, puzzles.length);
    const puzzle = puzzles[ordinal];
    if (!puzzle) throw new BadRequestException('Please seed daily puzzles');
    const played = await this.prisma.khelSession.findUnique({
      where: { userId_dailyKey: { userId, dailyKey: `puzzle:${date}` } },
    });
    const unlocked = await this.prisma.recipe.findMany({
      where: { userId, notes: { startsWith: 'Postcard:' } },
      select: { id: true, name: true, notes: true },
    });
    return {
      balance: sum._sum.amount ?? 0,
      mealRewardsLeft: Math.max(0, WORLD_RULES.mealDailyCap - mealRewards),
      gamesRewarded: Math.min(WORLD_RULES.rewardedGames, games),
      quests: quests.map((row) => ({
        id: row.id,
        title: row.quest.titleEn,
        metric: QuestMetricSchema.parse(row.quest.metric),
        progress: row.progress,
        target: row.target,
        coins: row.quest.coinReward,
        xp: row.quest.xpReward,
        completed: row.completedAt !== null,
      })),
      shop: items
        .filter(
          (item) =>
            item.code !== 'mango-season' ||
            [3, 4, 5, 6].includes(Number(date.slice(5, 7))) ||
            inventory.some((owned) => owned.itemId === item.id),
        )
        .map((item) => ({
          ...item,
          slot: RoomSlotSchema.parse(item.slot),
          owned: inventory.some((owned) => owned.itemId === item.id),
          equipped: inventory.some(
            (owned) => owned.itemId === item.id && owned.equipped,
          ),
        })),
      adventure: latest
        ? {
            id: latest.id,
            place: latest.postcard.place,
            startedAt: latest.startedAt.toISOString(),
            returnsAt: latest.returnsAt.toISOString(),
            ready: now >= latest.returnsAt,
            collected: latest.collectedAt !== null,
          }
        : null,
      adventureAvailable:
        (!latest || fromDbDate(latest.localDate) !== date) &&
        (!latest || latest.collectedAt !== null),
      postcards: adventures
        .filter((adventure) => adventure.collectedAt)
        .map((adventure) => {
          const recipe = unlocked.find(
            (row) => row.notes === `Postcard:${adventure.id}`,
          );
          return {
            id: adventure.id,
            place: adventure.postcard.place,
            fact: adventure.postcard.fact,
            needsReview: adventure.postcard.needsReview,
            recipeId: recipe?.id ?? null,
            recipeName: recipe?.name ?? null,
          };
        }),
      swapCards: cards.map((row) => ({
        id: row.card.id,
        title: row.card.title,
        description: row.card.description,
      })),
      puzzle: {
        ordinal: puzzle.ordinal + 1,
        question: puzzle.question,
        played: played?.completedAt !== null && played !== null,
      },
    };
  }

  async buy(userId: string, itemId: string) {
    const { date } = await this.context(userId);
    await this.withUser(userId, async (tx) => {
      const item = await tx.buddyShopItem.findUnique({ where: { id: itemId } });
      if (!item) throw new NotFoundException('Shop item not found');
      if (
        item.code === 'mango-season' &&
        ![3, 4, 5, 6].includes(Number(date.slice(5, 7)))
      ) {
        throw new BadRequestException(
          'Mango Season outfits are available March through June.',
        );
      }
      const owned = await tx.buddyInventory.findUnique({
        where: { userId_itemId: { userId, itemId } },
      });
      if (owned) return;
      if (!canPurchase(await this.balance(tx, userId), item.price, false))
        throw new BadRequestException(
          'Not enough coins yet. Keep enjoying your check-ins!',
        );
      await tx.coinLedger.create({
        data: {
          userId,
          localDate: toDbDate(date),
          eventKey: `purchase:${itemId}`,
          amount: -item.price,
          reason: 'PURCHASE',
        },
      });
      await tx.buddyInventory.create({ data: { userId, itemId } });
    });
    return this.state(userId);
  }

  async equip(userId: string, itemId: string, equipped: boolean) {
    await this.withUser(userId, async (tx) => {
      const owned = await tx.buddyInventory.findUnique({
        where: { userId_itemId: { userId, itemId } },
        include: { item: true },
      });
      if (!owned)
        throw new BadRequestException('Buy this item before placing it');
      if (equipped)
        await tx.buddyInventory.updateMany({
          where: { userId, item: { slot: owned.item.slot } },
          data: { equipped: false },
        });
      await tx.buddyInventory.update({
        where: { id: owned.id },
        data: { equipped },
      });
    });
    return this.state(userId);
  }

  async startAdventure(userId: string) {
    const { date, now } = await this.context(userId);
    await this.withUser(userId, async (tx) => {
      if (
        await tx.buddyAdventure.findUnique({
          where: { userId_localDate: { userId, localDate: toDbDate(date) } },
        })
      )
        throw new BadRequestException(
          'Your buddy already went exploring today',
        );
      if (
        await tx.buddyAdventure.findFirst({
          where: { userId, collectedAt: null },
        })
      )
        throw new BadRequestException(
          'Read your returning postcard before the next adventure',
        );
      const postcards = await tx.buddyPostcard.findMany({
        orderBy: { code: 'asc' },
      });
      const count = await tx.buddyAdventure.count({ where: { userId } });
      const postcard = postcards[count % postcards.length];
      if (!postcard) throw new BadRequestException('Please seed postcards');
      await tx.buddyAdventure.create({
        data: {
          userId,
          localDate: toDbDate(date),
          startedAt: now,
          returnsAt: adventureReturn(now, 0),
          postcardId: postcard.id,
        },
      });
    });
    return this.state(userId);
  }

  async collectAdventure(userId: string, id: string) {
    await this.sync(userId);
    await this.withUser(userId, async (tx) => {
      const adventure = await tx.buddyAdventure.findFirst({
        where: { id, userId },
        include: { postcard: true },
      });
      if (!adventure) throw new NotFoundException('Adventure not found');
      if (adventure.collectedAt) return;
      if (new Date() < adventure.returnsAt)
        throw new BadRequestException('Your buddy is still exploring');
      const recipe = RecipeUnlockSchema.safeParse(adventure.postcard.recipe);
      if (recipe.success) {
        const ingredients = [];
        for (const input of recipe.data.ingredients) {
          const food = await tx.food.findFirst({
            where: {
              source: 'IFCT',
              sourceRef: `placeholder:${input.slug}`,
              deletedAt: null,
            },
            include: { servingUnits: true },
          });
          if (!food) continue;
          const grams = gramsPerUnitFor(food.servingUnits, input.unitName);
          if (grams === null) continue;
          ingredients.push({
            foodId: food.id,
            quantity: input.quantity,
            unitName: input.unitName,
            gramsTotal: input.quantity * grams,
          });
        }
        if (ingredients.length === recipe.data.ingredients.length)
          await tx.recipe.create({
            data: {
              userId,
              name: recipe.data.name,
              servings: recipe.data.servings,
              notes: `Postcard:${adventure.id}`,
              ingredients: { create: ingredients },
            },
          });
      }
      await tx.buddyAdventure.update({
        where: { id },
        data: { collectedAt: new Date() },
      });
    });
    return this.state(userId);
  }

  async water(userId: string, amountMl: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { consentHealthAt: true },
    });
    if (!user?.consentHealthAt)
      throw new BadRequestException(
        'Please complete health-data consent first',
      );
    await this.prisma.waterLog.create({
      data: { userId, amountMl, loggedAt: new Date() },
    });
    return this.state(userId);
  }
}
