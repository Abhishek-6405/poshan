import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  IdentifiedMealSchema,
  PhotoNoticeAckSchema,
  PhotoLoggingStatusSchema,
  PhotoScanResponseSchema,
  photoFoodNutrition,
  photoMealTotals,
  type FoodDetail,
  type FoodSummary,
  type IdentifiedMealPart,
  scoreFoodMatch,
  smartMealTip,
  activeFestival,
  FestivalModeSchema,
  type IdentifiedMealItem,
  type ParsedMealSuggestion,
  type PhotoScanItem,
  type PhotoScanStatus,
} from '@poshan/shared';
import { localDateOf } from '@poshan/shared';
import { getUserTimezone } from '../../common/user-timezone';
import { toDbDate } from '../../common/local-date';
import { PrismaService } from '../../prisma/prisma.service';
import { FoodsService } from '../foods/foods.service';
import {
  AnthropicAiService,
  AiProviderFailure,
  providerFailureDiagnostic,
} from './anthropic-ai.service';
import {
  MEAL_PHOTO_PROVIDER,
  type MealPhotoProvider,
} from './meal-photo-provider';
import { OllamaOfflineFailure } from './ollama-ai.service';

export const DEFAULT_AI_DAILY_SCAN_LIMIT = 20;
export const MAX_MEAL_PHOTO_BYTES = 5 * 1024 * 1024;
export const MIN_AI_FOOD_MATCH_SCORE = 0.92;

type ScoredFood = { food: FoodSummary; score: number };

function configuredDailyLimit(): number {
  const value = Number(process.env.AI_DAILY_SCAN_LIMIT);
  return Number.isInteger(value) && value > 0
    ? Math.min(value, 1000)
    : DEFAULT_AI_DAILY_SCAN_LIMIT;
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly dailyLimit = configuredDailyLimit();

  constructor(
    private readonly prisma: PrismaService,
    private readonly foods: FoodsService,
    private readonly anthropic: AnthropicAiService,
    @Optional()
    @Inject(MEAL_PHOTO_PROVIDER)
    private readonly photoProvider?: MealPhotoProvider,
  ) {}

  private get photo(): MealPhotoProvider {
    return this.photoProvider ?? this.anthropic;
  }

  async photoStatus(userId: string) {
    const timezone = await getUserTimezone(this.prisma, userId);
    const date = localDateOf(new Date(), timezone);
    const [profile, usage] = await Promise.all([
      this.prisma.userProfile.findUnique({
        where: { userId },
        select: { photoAiNoticeAcceptedAt: true },
      }),
      this.prisma.aiDailyUsage.findUnique({
        where: { userId_localDate: { userId, localDate: toDbDate(date) } },
        select: { mealPhotoScans: true },
      }),
    ]);
    return PhotoLoggingStatusSchema.parse({
      available: this.photo.available,
      noticeAccepted:
        profile?.photoAiNoticeAcceptedAt !== null &&
        profile?.photoAiNoticeAcceptedAt !== undefined,
      scansRemaining: Math.max(
        0,
        this.dailyLimit - (usage?.mealPhotoScans ?? 0),
      ),
      dailyLimit: this.dailyLimit,
    });
  }

  async acceptPhotoNotice(userId: string, input: unknown) {
    PhotoNoticeAckSchema.parse(input);
    await this.prisma.userProfile.upsert({
      where: { userId },
      update: { photoAiNoticeAcceptedAt: new Date() },
      create: { userId, photoAiNoticeAcceptedAt: new Date() },
    });
    return this.photoStatus(userId);
  }

  async scanMealPhoto(
    userId: string,
    image: Buffer,
    mediaType: 'image/jpeg' | 'image/png',
    execution: {
      signal?: AbortSignal;
      onStage?: (status: PhotoScanStatus) => void;
    } = {},
  ) {
    if (!image.length || image.length > MAX_MEAL_PHOTO_BYTES) {
      image.fill(0);
      throw new BadRequestException('Choose a photo smaller than 5 MB.');
    }
    let chargedDate: string | null = null;
    try {
      if (!this.photo.available) throw this.unavailable();
      const timezone = await getUserTimezone(this.prisma, userId);
      const date = localDateOf(new Date(), timezone);
      const profile = await this.prisma.userProfile.findUnique({
        where: { userId },
        select: {
          photoAiNoticeAcceptedAt: true,
          dietType: true,
          festivalMode: true,
          festivalStart: true,
          festivalEnd: true,
        },
      });
      if (!profile?.photoAiNoticeAcceptedAt) {
        throw new ForbiddenException(
          'Please confirm the photo privacy notice before scanning.',
        );
      }

      execution.signal?.throwIfAborted();
      if ((await this.scanCount(userId, date)) >= this.dailyLimit) {
        throw new HttpException(
          'You have used today’s photo scans. Try again tomorrow.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      execution.onStage?.('finding_dishes');
      const identified = IdentifiedMealSchema.parse(
        await this.photo.identifyPhoto(
          image,
          mediaType,
          profile.dietType,
          execution.signal,
        ),
      );
      execution.signal?.throwIfAborted();
      execution.onStage?.('matching_foods');
      const items: PhotoScanItem[] = [];
      for (const item of identified.items) {
        execution.signal?.throwIfAborted();
        const wholeMatch = await this.findFoodMatches(userId, item.name);
        if (
          item.parts?.length &&
          (wholeMatch[0]?.score ?? 0) < MIN_AI_FOOD_MATCH_SCORE
        ) {
          for (const part of item.parts) {
            items.push(await this.matchForPhoto(userId, part, items.length));
          }
        } else {
          items.push(
            await this.matchForPhoto(userId, item, items.length, wholeMatch),
          );
        }
      }
      execution.signal?.throwIfAborted();
      execution.onStage?.('calculating');
      const [target] = await Promise.all([
        this.prisma.macroTarget.findFirst({
          where: { userId, weekStartDate: { lte: toDbDate(date) } },
          orderBy: { weekStartDate: 'desc' },
          select: {
            caloriesKcal: true,
            proteinG: true,
            carbsG: true,
            fatG: true,
          },
        }),
      ]);
      const totals = photoMealTotals(
        items.map((item) => ({ nutrition: item.nutrition, include: true })),
      );
      const tip = smartMealTip(
        profile.dietType,
        totals.proteinG,
        target?.proteinG ?? null,
        activeFestival(
          {
            festivalMode: FestivalModeSchema.safeParse(profile.festivalMode)
              .success
              ? FestivalModeSchema.parse(profile.festivalMode)
              : null,
            festivalStart:
              profile.festivalStart?.toISOString().slice(0, 10) ?? null,
            festivalEnd:
              profile.festivalEnd?.toISOString().slice(0, 10) ?? null,
          },
          date,
        ),
      );
      const result = PhotoScanResponseSchema.parse({
        items,
        targets: target ?? null,
        tip,
        scansRemaining: 0,
      });
      execution.signal?.throwIfAborted();
      await this.reservePhotoScan(userId, date, execution.signal);
      chargedDate = date;
      execution.signal?.throwIfAborted();
      result.scansRemaining = Math.max(
        0,
        this.dailyLimit - (await this.scanCount(userId, date)),
      );
      execution.signal?.throwIfAborted();
      return result;
    } catch (error) {
      this.logger.warn({
        event: 'meal_photo_scan_failed',
        provider:
          process.env.AI_PROVIDER?.trim().toLowerCase() === 'ollama'
            ? 'ollama'
            : process.env.AI_PROVIDER?.trim().toLowerCase() === 'gemini'
              ? 'gemini'
              : 'anthropic',
        providerConfigured: this.photo.available,
        code: error instanceof AiProviderFailure ? error.code : 'SCAN_FAILED',
        ...providerFailureDiagnostic(error),
      });
      if (chargedDate) {
        await this.prisma.aiDailyUsage.updateMany({
          where: {
            userId,
            localDate: toDbDate(chargedDate),
            mealPhotoScans: { gt: 0 },
          },
          data: { mealPhotoScans: { decrement: 1 } },
        });
      }
      if (error instanceof HttpException) throw error;
      if (
        error instanceof AiProviderFailure ||
        error instanceof OllamaOfflineFailure
      ) {
        throw new ServiceUnavailableException(error.message);
      }
      throw this.unavailable();
    } finally {
      image.fill(0);
    }
  }

  async assertPhotoScanAllowed(userId: string): Promise<void> {
    const status = await this.photoStatus(userId);
    if (!status.available) throw this.unavailable();
    if (!status.noticeAccepted)
      throw new ForbiddenException(
        'Please confirm the photo privacy notice before scanning.',
      );
    if (!status.scansRemaining)
      throw new HttpException(
        'You have used today’s photo scans. Try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
  }

  async parseMealText(
    userId: string,
    text: string,
  ): Promise<ParsedMealSuggestion[]> {
    const identified = IdentifiedMealSchema.parse(
      await this.anthropic.identifyText(text),
    );
    const suggestions: ParsedMealSuggestion[] = [];
    for (const item of identified.items) {
      const wholeMatch = await this.findFoodMatches(userId, item.name);
      if (
        item.parts?.length &&
        (wholeMatch[0]?.score ?? 0) < MIN_AI_FOOD_MATCH_SCORE
      ) {
        for (const part of item.parts) {
          suggestions.push(await this.matchForText(userId, part));
        }
      } else {
        suggestions.push(await this.matchForText(userId, item));
      }
    }
    return suggestions;
  }

  private async reservePhotoScan(
    userId: string,
    date: string,
    signal?: AbortSignal,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      signal?.throwIfAborted();
      await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User"
        WHERE "id" = ${userId} AND "deletedAt" IS NULL
        FOR UPDATE
      `;
      await tx.aiDailyUsage.upsert({
        where: { userId_localDate: { userId, localDate: toDbDate(date) } },
        update: {},
        create: { userId, localDate: toDbDate(date) },
      });
      const updated = await tx.aiDailyUsage.updateMany({
        where: {
          userId,
          localDate: toDbDate(date),
          mealPhotoScans: { lt: this.dailyLimit },
        },
        data: { mealPhotoScans: { increment: 1 } },
      });
      signal?.throwIfAborted();
      if (!updated.count) {
        throw new HttpException(
          'You have used today’s photo scans. Try again tomorrow.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    });
  }

  private async scanCount(userId: string, date: string): Promise<number> {
    const usage = await this.prisma.aiDailyUsage.findUnique({
      where: { userId_localDate: { userId, localDate: toDbDate(date) } },
      select: { mealPhotoScans: true },
    });
    return usage?.mealPhotoScans ?? 0;
  }

  private async matchForPhoto(
    userId: string,
    item: IdentifiedMealItem,
    index: number,
    candidates?: ScoredFood[],
  ): Promise<PhotoScanItem> {
    const matches =
      candidates ?? (await this.findFoodMatches(userId, item.name));
    const best = matches[0];
    if (!best || best.score < MIN_AI_FOOD_MATCH_SCORE) {
      return {
        id: `photo-item-${index}`,
        query: item.name,
        seenName: item.name,
        quantity: item.quantity,
        unitName: item.unitName,
        unitMatched: false,
        cookedWithOil: item.cookedWithOil,
        confidence: item.confidence,
        matchQuality: best?.score ?? null,
        alternatives: matches.slice(0, 3).map((match) => match.food),
        food: null,
        nutrition: null,
      };
    }
    const food = (await this.foods.getById(userId, best.food.id)).food;
    const mapped = this.mapPhotoUnit(food, item.unitName, item.quantity);
    if (!food.nutrientsPer100g || mapped.gramsPerUnit === null) {
      return {
        id: `photo-item-${index}`,
        query: item.name,
        seenName: item.name,
        quantity: mapped.quantity,
        unitName: mapped.unitName,
        unitMatched: false,
        cookedWithOil: item.cookedWithOil,
        confidence: item.confidence,
        matchQuality: best.score,
        alternatives: [],
        food: null,
        nutrition: null,
      };
    }
    return {
      id: `photo-item-${index}`,
      query: item.name,
      seenName: item.name,
      quantity: mapped.quantity,
      unitName: mapped.unitName,
      unitMatched: mapped.unitMatched,
      cookedWithOil: item.cookedWithOil,
      confidence: item.confidence,
      matchQuality: best.score,
      alternatives:
        item.confidence < 0.6
          ? matches
              .filter((match) => match.food.id !== food.id)
              .slice(0, 2)
              .map((match) => match.food)
          : [],
      food,
      nutrition: photoFoodNutrition(
        food.nutrientsPer100g,
        mapped.quantity,
        mapped.gramsPerUnit,
      ),
    };
  }

  private async matchForText(
    userId: string,
    item: IdentifiedMealPart,
  ): Promise<ParsedMealSuggestion> {
    const candidate = (await this.findFoodMatches(userId, item.name))[0];
    const food =
      candidate && candidate.score >= MIN_AI_FOOD_MATCH_SCORE
        ? (await this.foods.getById(userId, candidate.food.id)).food
        : null;
    const mapped = food
      ? this.mapPhotoUnit(food, item.unitName, item.quantity)
      : {
          unitName: item.unitName,
          quantity: item.quantity,
          unitMatched: false,
        };
    return {
      text: `${item.quantity} ${item.unitName} ${item.name}`,
      query: item.name,
      quantity: mapped.quantity,
      unitName: mapped.unitName,
      unitMatched: mapped.unitMatched,
      food,
    };
  }

  private async findFoodMatches(
    userId: string,
    query: string,
  ): Promise<ScoredFood[]> {
    const items = await this.foods.closestMatches(userId, query, 10);
    return items
      .filter((food) => food.matchesDiet !== false)
      .map((food) => ({ food, score: scoreFoodMatch(query, food) }))
      .sort((left, right) => right.score - left.score)
      .slice(0, 3);
  }

  private mapPhotoUnit(
    food: FoodDetail,
    requestedUnit: string,
    requestedQuantity: number,
  ): {
    unitName: string;
    quantity: number;
    gramsPerUnit: number | null;
    unitMatched: boolean;
  } {
    const units = food.servingUnits.some((unit) => unit.name === 'g')
      ? food.servingUnits
      : [
          ...food.servingUnits,
          { id: 'ai-grams', name: 'g', gramsPerUnit: 1, isDefault: false },
        ];
    const exact = units.find((unit) => unit.name === requestedUnit);
    if (exact) {
      return {
        unitName: exact.name,
        quantity: requestedQuantity,
        gramsPerUnit: exact.gramsPerUnit,
        unitMatched: true,
      };
    }
    if (requestedUnit === 'glass') {
      const ml = units.find((unit) => unit.name === 'ml');
      if (ml) {
        return {
          unitName: 'ml',
          quantity: requestedQuantity * 250,
          gramsPerUnit: ml.gramsPerUnit,
          unitMatched: false,
        };
      }
    }
    const closestByUnit: Record<string, string[]> = {
      katori: ['plate', 'piece'],
      piece: ['katori', 'plate'],
      plate: ['katori', 'piece'],
      glass: ['ml'],
      spoon: ['handful', 'g'],
      handful: ['spoon', 'g'],
      g: [],
      ml: ['g'],
    };
    for (const name of closestByUnit[requestedUnit] ?? []) {
      const closest = units.find((unit) => unit.name === name);
      if (closest) {
        return {
          unitName: closest.name,
          quantity: requestedQuantity,
          gramsPerUnit: closest.gramsPerUnit,
          unitMatched: false,
        };
      }
    }
    const defaultUnit = food.defaultUnit;
    if (defaultUnit) {
      return {
        unitName: defaultUnit.name,
        quantity: requestedQuantity,
        gramsPerUnit: defaultUnit.gramsPerUnit,
        unitMatched: false,
      };
    }
    return {
      unitName: 'g',
      quantity: requestedQuantity * 100,
      gramsPerUnit: 1,
      unitMatched: false,
    };
  }

  private unavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException(
      'Photo scan is unavailable right now. You can search or type your meal instead.',
    );
  }
}
