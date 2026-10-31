import { z } from "zod";
import type { MacroAmounts, NutritionSnapshot } from "./nutrition";
import { localDateOf } from "./dates";
import { FoodDataStatusSchema } from "./foods";
import { ThaliThemeSchema } from "./khel";

export const WORLD_RULES = {
  mealCoins: 10,
  mealDailyCap: 3,
  rewardedGames: 5,
  questCoins: 20,
  questXp: 20,
  adventureHours: 3,
  shorteningMinutes: 15,
  maxShortenings: 4,
} as const;
export const RoomSlotSchema = z.enum([
  "wall",
  "floor",
  "plant",
  "lamp",
  "rug",
  "outfit",
  "hat",
  "accessory",
  "sofa",
  "bed",
  "bookshelf",
]);
export type RoomSlot = z.infer<typeof RoomSlotSchema>;
export const QuestMetricSchema = z.enum([
  "MEALS",
  "MAIN_MEALS",
  "PROTEIN",
  "WATER",
  "COLORS",
  "VARIETY",
]);
export type QuestMetric = z.infer<typeof QuestMetricSchema>;
export const GameKindSchema = z.enum(["WHICH_MORE", "THALI", "PUZZLE"]);
export type GameKind = z.infer<typeof GameKindSchema>;

export function coinBalance(entries: { amount: number }[]): number {
  return entries.reduce((total, entry) => total + entry.amount, 0);
}
export function cappedReward(
  completedBefore: number,
  limit: number,
  reward: number,
): number {
  return completedBefore < limit ? reward : 0;
}
export function canPurchase(
  balance: number,
  price: number,
  owned: boolean,
): boolean {
  return !owned && Number.isInteger(price) && price > 0 && balance >= price;
}
export function puzzleOrdinal(
  now: Date,
  timezone: string,
  count: number,
): number {
  const day = Math.floor(
    new Date(`${localDateOf(now, timezone)}T00:00:00Z`).getTime() / 86400000,
  );
  return ((day % count) + count) % count;
}
export function adventureReturn(started: Date, meals: number): Date {
  return new Date(
    started.getTime() +
      WORLD_RULES.adventureHours * 3600000 -
      Math.min(Math.max(0, meals), WORLD_RULES.maxShortenings) *
        WORLD_RULES.shorteningMinutes *
        60000,
  );
}
export type QuestFacts = {
  meals: number;
  mainMeals: number;
  protein: number;
  waterMl: number;
  colors: number;
  foods: number;
};
export function questProgress(
  metric: QuestMetric,
  target: number,
  facts: QuestFacts,
): number {
  const progress = {
    MEALS: facts.meals,
    MAIN_MEALS: facts.mainMeals,
    PROTEIN: facts.protein,
    WATER: facts.waterMl,
    COLORS: facts.colors,
    VARIETY: facts.foods,
  }[metric];
  return Math.min(target, Math.max(0, Math.floor(progress)));
}
export function comparisonWinner(left: number, right: number): number {
  return Math.abs(left - right) < 0.5 ? 2 : left > right ? 0 : 1;
}
export function whichScore(
  answers: { choice: number; winner: number }[],
): number {
  return answers.filter((answer) => answer.choice === answer.winner).length;
}
export const MissionSchema = z.object({
  minCalories: z.number(),
  maxCalories: z.number(),
  proteinMin: z.number(),
  carbsMin: z.number(),
  fatMin: z.number(),
});
export type ThaliMission = z.infer<typeof MissionSchema>;
export function thaliMission(target: MacroAmounts): ThaliMission {
  const center = Math.max(450, target.caloriesKcal / 3);
  return {
    minCalories: Math.max(350, Math.round(center * 0.8)),
    maxCalories: Math.round(center * 1.15),
    proteinMin: Math.max(
      15,
      Math.min(40, Math.round((target.proteinG / 3) * 0.7)),
    ),
    carbsMin: 30,
    fatMin: 8,
  };
}
export function scoreThali(
  nutrition: NutritionSnapshot,
  mission: ThaliMission,
  distinctFoods: number,
  vegetable: boolean,
): number {
  if (
    nutrition.energyKcal < mission.minCalories ||
    distinctFoods < 3 ||
    !vegetable ||
    nutrition.carbsG < mission.carbsMin ||
    nutrition.fatG < mission.fatMin
  )
    return 0;
  return Math.min(
    30,
    10 +
      (nutrition.energyKcal <= mission.maxCalories ? 10 : 0) +
      (nutrition.proteinG >= mission.proteinMin ? 10 : 0),
  );
}

export const WorldQuestSchema = z.object({
  id: z.string(),
  title: z.string(),
  metric: QuestMetricSchema,
  progress: z.number(),
  target: z.number(),
  coins: z.number(),
  xp: z.number(),
  completed: z.boolean(),
});
export type WorldQuest = z.infer<typeof WorldQuestSchema>;
export const ShopItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  slot: RoomSlotSchema,
  price: z.number(),
  color: z.string(),
  owned: z.boolean(),
  equipped: z.boolean(),
});
export type ShopItem = z.infer<typeof ShopItemSchema>;
export const BuddyAppearanceSchema = z
  .object({
    buddyName: z.string(),
    buddyType: z.enum([
      "MANGO",
      "KELA",
      "CHIKOO",
      "AMROOD",
      "JAMUN",
      "NARIYAL",
      "SANTRA",
      "ANAAR",
    ]),
    clothes: z.array(
      z
        .object({ code: z.string(), slot: RoomSlotSchema, color: z.string() })
        .strict(),
    ),
  })
  .strict();
export type BuddyAppearance = z.infer<typeof BuddyAppearanceSchema>;
export const BuddyRoomContextSchema = z
  .object({
    meals: z.array(
      z
        .object({
          id: z.string(),
          at: z.string(),
          food: z
            .object({ name: z.string(), iconId: z.string().nullable() })
            .strict(),
        })
        .strict(),
    ),
    water: z.array(z.object({ id: z.string(), at: z.string() }).strict()),
    walks: z.array(z.object({ id: z.string(), at: z.string() }).strict()),
    streak: z.number().int().nonnegative(),
    visitors: z.array(BuddyAppearanceSchema),
  })
  .strict();
export type BuddyRoomContext = z.infer<typeof BuddyRoomContextSchema>;
export const PostcardSchema = z.object({
  id: z.string(),
  place: z.string(),
  fact: z.string(),
  needsReview: z.boolean(),
  recipeId: z.string().nullable(),
  recipeName: z.string().nullable(),
});
export const AdventureSchema = z.object({
  id: z.string(),
  place: z.string(),
  startedAt: z.string(),
  returnsAt: z.string(),
  ready: z.boolean(),
  collected: z.boolean(),
});
export const PuzzlePreviewSchema = z.object({
  ordinal: z.number(),
  question: z.string(),
  played: z.boolean(),
});
export const WorldStateSchema = z.object({
  balance: z.number(),
  mealRewardsLeft: z.number(),
  gamesRewarded: z.number(),
  quests: z.array(WorldQuestSchema),
  shop: z.array(ShopItemSchema),
  adventure: AdventureSchema.nullable(),
  adventureAvailable: z.boolean(),
  postcards: z.array(PostcardSchema),
  swapCards: z.array(
    z.object({ id: z.string(), title: z.string(), description: z.string() }),
  ),
  puzzle: PuzzlePreviewSchema,
});
export type WorldState = z.infer<typeof WorldStateSchema>;
export const GameFoodSchema = z.object({
  id: z.string(),
  name: z.string(),
  nameHi: z.string().nullable().optional(),
  nameMr: z.string().nullable().optional(),
  unit: z.string(),
  grams: z.number(),
  calories: z.number().optional(),
  protein: z.number().optional(),
  carbs: z.number().optional(),
  fat: z.number().optional(),
  vegetable: z.boolean(),
  unverified: z.boolean(),
  dataStatus: FoodDataStatusSchema.optional(),
  sourceName: z.string().nullable().optional(),
  sourceCode: z.string().nullable().optional(),
});
export type GameFood = z.infer<typeof GameFoodSchema>;
export const GameViewSchema = z.object({
  id: z.string(),
  kind: GameKindSchema,
  round: z.number(),
  rounds: z.number(),
  score: z.number(),
  coins: z.number(),
  completed: z.boolean(),
  theme: ThaliThemeSchema.optional(),
  bestScores: z.record(ThaliThemeSchema, z.number()).optional(),
  question: z.string(),
  foods: z.array(GameFoodSchema),
  choices: z.array(z.string()),
  mission: MissionSchema.nullable(),
  endsAt: z.string().nullable(),
  feedback: z.string().nullable(),
  share: z.string().nullable(),
});
export type GameView = z.infer<typeof GameViewSchema>;
export const StartGameSchema = z.object({
  kind: GameKindSchema,
  theme: ThaliThemeSchema.optional(),
});
export const GameAnswerSchema = z
  .object({
    round: z.number().int().min(0).max(10).optional(),
    choice: z.number().int().min(0).max(3).optional(),
    items: z
      .array(
        z.object({
          foodId: z.string().uuid(),
          quantity: z.number().min(0.5).max(3),
        }),
      )
      .max(8)
      .optional(),
  })
  .strict();
export type GameAnswer = z.infer<typeof GameAnswerSchema>;
export const BuyItemSchema = z.object({ itemId: z.string().uuid() }).strict();
export const EquipItemSchema = z
  .object({ itemId: z.string().uuid(), equipped: z.boolean() })
  .strict();
export const WaterLogSchema = z
  .object({ amountMl: z.number().int().min(50).max(1000) })
  .strict();
