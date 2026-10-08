import { Injectable, NotFoundException } from '@nestjs/common';
import { FoodSource, Prisma } from '@prisma/client';
import {
  normalizeSearchText,
  rankFoodSearchResults,
  scoreFoodMatch,
  activeFestival,
  FestivalModeSchema,
  festivalAllows,
  localDateOf,
  type AddFavoriteResponse,
  type BarcodeLookupResponse,
  type DietType,
  type FavoritesListResponse,
  type FoodDetailResponse,
  type FoodSearchQuery,
  type FoodSearchResponse,
} from '@poshan/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { getKatoriSize } from '../../common/katori-preference';
import {
  foodInclude,
  toFoodDetail,
  toFoodSummary,
  type FoodRow,
} from './foods.mappers';
import { OpenFoodFactsClient } from './open-food-facts.client';
import { parseOpenFoodFactsProduct } from './open-food-facts.parser';

/** How many fuzzy candidates the database returns before ranking in code. */
const SEARCH_CANDIDATES = 60;
/** Lower than pg_trgm's 0.6 default so small typos in aliases ("chapti") still match. */
const WORD_SIMILARITY_THRESHOLD = '0.4';

const BARCODE_MESSAGES = {
  NOT_FOUND: "We couldn't find this barcode. Try searching by name instead.",
  INCOMPLETE:
    "We found this product, but it doesn't have enough nutrition information to use. Try searching by name.",
  UNAVAILABLE:
    "We couldn't reach Open Food Facts right now. Please try again in a moment, or search by name.",
} as const;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

@Injectable()
export class FoodsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly offClient: OpenFoodFactsClient,
  ) {}

  async search(
    userId: string,
    query: FoodSearchQuery,
  ): Promise<Omit<FoodSearchResponse, 'recipes'>> {
    const term = normalizeSearchText(query.q);
    if (!term) return { items: [] };

    const like = `%${escapeLike(term)}%`;
    const [, candidates] = await this.prisma.$transaction([
      this.prisma
        .$queryRaw`SELECT set_config('pg_trgm.word_similarity_threshold', ${WORD_SIMILARITY_THRESHOLD}, true)`,
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT f."id"
        FROM "Food" f
        WHERE f."deletedAt" IS NULL
          AND (
            f."nameEn" % ${term}
            OR ${term} <% food_search_document(f."nameEn", f."aliases")
            OR food_search_document(f."nameEn", f."aliases") LIKE ${like}
            OR lower(coalesce(f."nameHi", '')) LIKE ${like}
            OR lower(coalesce(f."nameMr", '')) LIKE ${like}
            OR coalesce(f."nameHi", '') % ${term}
            OR coalesce(f."nameMr", '') % ${term}
          )
        ORDER BY GREATEST(
          similarity(f."nameEn", ${term}),
          word_similarity(${term}, food_search_document(f."nameEn", f."aliases"))
        ) DESC
        LIMIT ${SEARCH_CANDIDATES}
      `,
    ]);
    if (candidates.length === 0) return { items: [] };

    const [dietType, rows] = await Promise.all([
      this.getDietType(userId),
      this.prisma.food.findMany({
        where: {
          id: { in: candidates.map((c) => c.id) },
          deletedAt: null,
        },
        include: foodInclude(userId),
      }),
    ]);
    const size = await getKatoriSize(this.prisma, userId);
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
    });
    const festival = FestivalModeSchema.safeParse(profile?.festivalMode);
    const mode = activeFestival(
      {
        festivalMode: festival.success ? festival.data : null,
        festivalStart:
          profile?.festivalStart?.toISOString().slice(0, 10) ?? null,
        festivalEnd: profile?.festivalEnd?.toISOString().slice(0, 10) ?? null,
      },
      localDateOf(new Date(), profile?.timezone ?? 'Asia/Kolkata'),
    );
    const summaries = rows
      .filter((row) => festivalAllows(row.festivalModes, mode))
      .map((row) => toFoodSummary(row, dietType, size));
    return {
      items: rankFoodSearchResults(query.q, summaries, dietType, query.limit),
    };
  }

  /** Top fuzzy candidates without the normal search cutoff, for correction UIs. */
  async closestMatches(userId: string, query: string, limit = 3) {
    const term = normalizeSearchText(query);
    if (!term) return [];
    const candidates = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT f."id"
      FROM "Food" f
      WHERE f."deletedAt" IS NULL
      ORDER BY GREATEST(
        similarity(lower(f."nameEn"), ${term}),
        word_similarity(${term}, food_search_document(f."nameEn", f."aliases")),
        similarity(lower(coalesce(f."nameHi", '')), ${term}),
        similarity(lower(coalesce(f."nameMr", '')), ${term}),
        word_similarity(${term}, lower(coalesce(f."nameHi", ''))),
        word_similarity(${term}, lower(coalesce(f."nameMr", '')))
      ) DESC, f."nameEn"
      LIMIT ${SEARCH_CANDIDATES}
    `;
    if (candidates.length === 0) return [];
    const [dietType, rows] = await Promise.all([
      this.getDietType(userId),
      this.prisma.food.findMany({
        where: {
          id: { in: candidates.map((candidate) => candidate.id) },
          deletedAt: null,
        },
        include: foodInclude(userId),
      }),
    ]);
    const size = await getKatoriSize(this.prisma, userId);
    return rows
      .map((row) => toFoodSummary(row, dietType, size))
      .map((food) => ({ food, score: scoreFoodMatch(query, food) }))
      .sort(
        (left, right) =>
          Number(right.food.matchesDiet !== false) -
            Number(left.food.matchesDiet !== false) ||
          right.score - left.score ||
          Number(right.food.isVerified) - Number(left.food.isVerified) ||
          left.food.nameEn.localeCompare(right.food.nameEn),
      )
      .slice(0, Math.max(1, Math.min(limit, 10)))
      .map(({ food }) => food);
  }

  async getById(userId: string, id: string): Promise<FoodDetailResponse> {
    const size = await getKatoriSize(this.prisma, userId);
    const [dietType, row] = await Promise.all([
      this.getDietType(userId),
      this.prisma.food.findUnique({
        where: { id },
        include: foodInclude(userId),
      }),
    ]);
    if (!row || row.deletedAt) {
      throw new NotFoundException('Food not found');
    }
    return { food: toFoodDetail(row, dietType, size) };
  }

  async lookupBarcode(
    userId: string,
    barcode: string,
  ): Promise<BarcodeLookupResponse> {
    const size = await getKatoriSize(this.prisma, userId);
    const dietType = await this.getDietType(userId);
    const existing = await this.prisma.food.findUnique({
      where: { barcode },
      include: foodInclude(userId),
    });
    if (existing) {
      return existing.deletedAt
        ? this.notFound('NOT_FOUND')
        : {
            found: true,
            food: toFoodDetail(existing, dietType, size),
            from: 'database',
          };
    }

    const lookup = await this.offClient.fetchProduct(barcode);
    if (lookup.status === 'unavailable') return this.notFound('UNAVAILABLE');
    if (lookup.status === 'not_found') return this.notFound('NOT_FOUND');

    const draft = parseOpenFoodFactsProduct(barcode, lookup.product);
    if (!draft) return this.notFound('INCOMPLETE');

    let row: FoodRow;
    try {
      row = await this.prisma.food.create({
        data: {
          nameEn: draft.nameEn,
          brand: draft.brand,
          barcode: draft.barcode,
          source: FoodSource.OPEN_FOOD_FACTS,
          sourceRef: draft.barcode,
          isVerified: false,
          isIndian: false,
          ...draft.dietTags,
          nutrients: { create: draft.nutrients },
          servingUnits: { create: draft.servingUnits },
        },
        include: foodInclude(userId),
      });
    } catch (err) {
      // Another request cached the same barcode first.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const cached = await this.prisma.food.findUnique({
          where: { barcode },
          include: foodInclude(userId),
        });
        if (cached)
          return {
            found: true,
            food: toFoodDetail(cached, dietType, size),
            from: 'database',
          };
      }
      throw err;
    }
    return {
      found: true,
      food: toFoodDetail(row, dietType, size),
      from: 'open_food_facts',
    };
  }

  async listFavorites(userId: string): Promise<FavoritesListResponse> {
    const size = await getKatoriSize(this.prisma, userId);
    const [dietType, favorites] = await Promise.all([
      this.getDietType(userId),
      this.prisma.foodFavorite.findMany({
        where: {
          userId,
          food: {
            deletedAt: null,
          },
        },
        orderBy: { createdAt: 'desc' },
        include: { food: { include: foodInclude(userId) } },
      }),
    ]);
    return {
      items: favorites.map((f) => toFoodSummary(f.food, dietType, size)),
    };
  }

  async addFavorite(
    userId: string,
    foodId: string,
  ): Promise<AddFavoriteResponse> {
    const food = await this.prisma.food.findUnique({ where: { id: foodId } });
    if (!food || food.deletedAt) {
      throw new NotFoundException('Food not found');
    }
    const favorite = await this.prisma.foodFavorite.upsert({
      where: { userId_foodId: { userId, foodId } },
      update: {},
      create: { userId, foodId },
    });
    return {
      favorite: { foodId, createdAt: favorite.createdAt.toISOString() },
    };
  }

  async removeFavorite(userId: string, foodId: string): Promise<{ ok: true }> {
    await this.prisma.foodFavorite.deleteMany({ where: { userId, foodId } });
    return { ok: true };
  }

  private async getDietType(userId: string): Promise<DietType | null> {
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { dietType: true },
    });
    return profile?.dietType ?? null;
  }

  private notFound(
    reason: keyof typeof BARCODE_MESSAGES,
  ): BarcodeLookupResponse {
    return { found: false, reason, message: BARCODE_MESSAGES[reason] };
  }
}
