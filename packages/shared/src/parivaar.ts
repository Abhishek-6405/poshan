import { z } from "zod";

export const MAX_PARIVAAR_MEMBERS = 8;
export const MAX_PARIVAARS_PER_USER = 3;
export const DAILY_PARIVAAR_CHEER_LIMIT = 5;

export const TEAM_QUEST_METRICS = ["PROTEIN", "BREAKFAST", "WATER"] as const;
export const TeamQuestMetricSchema = z.enum(TEAM_QUEST_METRICS);
export type TeamQuestMetric = z.infer<typeof TeamQuestMetricSchema>;

export const TEAM_QUEST_TEMPLATES = [
  {
    code: "protein-five-days",
    title: "Everyone hits their protein target on 5 days this week",
    metric: "PROTEIN",
    targetDays: 5,
    rewardCoins: 100,
    rewardXp: 50,
  },
  {
    code: "breakfast-five-days",
    title: "Everyone logs breakfast on 5 days this week",
    metric: "BREAKFAST",
    targetDays: 5,
    rewardCoins: 100,
    rewardXp: 50,
  },
  {
    code: "water-four-days",
    title: "Everyone drinks 8 glasses of water on 4 days this week",
    metric: "WATER",
    targetDays: 4,
    rewardCoins: 100,
    rewardXp: 50,
  },
] as const;

export const PARIVAAR_CHEERS = [
  { code: "YOU_GOT_THIS", text: "You’ve got this!" },
  { code: "PROUD_OF_YOU", text: "Proud of you!" },
  { code: "HERE_FOR_YOU", text: "Here for you." },
  { code: "LOVELY_CHECK_IN", text: "Lovely check-in!" },
] as const;
export const ParivaarCheerKindSchema = z.enum([
  "YOU_GOT_THIS",
  "PROUD_OF_YOU",
  "HERE_FOR_YOU",
  "LOVELY_CHECK_IN",
]);
export type ParivaarCheerKind = z.infer<typeof ParivaarCheerKindSchema>;

export const CreateParivaarSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
  })
  .strict();
export const JoinParivaarSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Z0-9-]{6,20}$/i),
  })
  .strict();
export const SendParivaarCheerSchema = z
  .object({
    toUserId: z.string().uuid(),
    kind: ParivaarCheerKindSchema,
  })
  .strict();
export const VoteParivaarQuestSchema = z
  .object({
    questCode: z.string().min(1).max(60),
  })
  .strict();

export const ParivaarMemberSchema = z
  .object({
    userId: z.string().uuid(),
    displayName: z.string(),
    buddyName: z.string(),
    buddyType: z.string(),
    currentStreak: z.number().int().nonnegative(),
    checkInDays: z.number().int().min(0).max(7),
    checkInTicks: z.array(z.boolean()).length(7),
    questTicks: z.array(z.boolean()).length(7),
  })
  .strict();
export type ParivaarMember = z.infer<typeof ParivaarMemberSchema>;

export const ParivaarQuestVoteSchema = z
  .object({
    code: z.string(),
    title: z.string(),
    votes: z.number().int().nonnegative(),
  })
  .strict();

export const ParivaarGroupSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    inviteCode: z.string(),
    ownerId: z.string().uuid(),
    isOwner: z.boolean(),
    members: z.array(ParivaarMemberSchema).max(MAX_PARIVAAR_MEMBERS),
    quest: z
      .object({
        code: z.string(),
        title: z.string(),
        targetDays: z.number().int().positive(),
        completed: z.boolean(),
        rewardCoins: z.number().int().nonnegative(),
        rewardXp: z.number().int().nonnegative(),
      })
      .strict(),
    nextQuests: z.array(ParivaarQuestVoteSchema),
    myNextQuestVote: z.string().nullable(),
    recentCheers: z.array(
      z
        .object({
          fromName: z.string(),
          toName: z.string(),
          kind: ParivaarCheerKindSchema,
          createdAt: z.string(),
        })
        .strict(),
    ),
  })
  .strict();
export type ParivaarGroup = z.infer<typeof ParivaarGroupSchema>;
export const ParivaarListSchema = z
  .object({
    groups: z.array(ParivaarGroupSchema).max(MAX_PARIVAARS_PER_USER),
  })
  .strict();
export type ParivaarList = z.infer<typeof ParivaarListSchema>;

export const FamilyHighScoreSchema = z
  .object({
    groupName: z.string(),
    memberName: z.string(),
    gameName: z.string(),
    score: z.number().int().nonnegative(),
  })
  .strict();
export const FamilyHighScoresSchema = z
  .object({
    scores: z.array(FamilyHighScoreSchema).max(24),
  })
  .strict();
export type FamilyHighScores = z.infer<typeof FamilyHighScoresSchema>;

export const FoodStoryPeriodSchema = z.enum(["week", "month"]);
export type FoodStoryPeriod = z.infer<typeof FoodStoryPeriodSchema>;
export const StoryHistorySchema = z.array(
  z.object({
    period: FoodStoryPeriodSchema,
    start: z.string(),
    label: z.string(),
  }),
);
export const FoodStorySchema = z
  .object({
    period: FoodStoryPeriodSchema,
    periodLabel: z.string(),
    differentFoods: z.number().int().nonnegative(),
    topProteinFood: z.string().nullable(),
    topProteinFoodHi: z.string().nullable().optional(),
    topProteinFoodMr: z.string().nullable().optional(),
    favouriteMeal: z.string().nullable(),
    favouriteMealHi: z.string().nullable().optional(),
    favouriteMealMr: z.string().nullable().optional(),
    longestStreakDays: z.number().int().nonnegative(),
    khelWins: z.number().int().nonnegative(),
    buddyName: z.string(),
    buddyStageName: z.string(),
  })
  .strict();
export type FoodStory = z.infer<typeof FoodStorySchema>;

export function canCreateParivaar(memberGroupCount: number): boolean {
  return memberGroupCount < MAX_PARIVAARS_PER_USER;
}

export function canJoinParivaar(memberCount: number): boolean {
  return memberCount < MAX_PARIVAAR_MEMBERS;
}

export function isValidParivaarInviteCode(code: string): boolean {
  return JoinParivaarSchema.safeParse({ code }).success;
}

export function canSendParivaarCheer(sentToday: number): boolean {
  return sentToday < DAILY_PARIVAAR_CHEER_LIMIT;
}

export function isTeamQuestComplete(
  memberTicks: boolean[][],
  targetDays: number,
): boolean {
  return (
    memberTicks.length > 0 &&
    memberTicks.every((ticks) => ticks.filter(Boolean).length >= targetDays)
  );
}

export type FoodStoryFoodLog = { name: string; proteinG: number };

export function calculateFoodStory(input: {
  period: FoodStoryPeriod;
  periodLabel: string;
  foods: FoodStoryFoodLog[];
  longestStreakDays: number;
  completedKhelScores: number[];
  buddyName: string;
  buddyStageName: string;
}): FoodStory {
  const foodsByName = new Map<
    string,
    { name: string; count: number; protein: number }
  >();
  for (const food of input.foods) {
    const key = food.name.trim().toLocaleLowerCase();
    if (!key) continue;
    const current = foodsByName.get(key) ?? {
      name: food.name,
      count: 0,
      protein: 0,
    };
    current.count += 1;
    current.protein += food.proteinG;
    foodsByName.set(key, current);
  }
  const foods = [...foodsByName.values()];
  const topProteinFood = [...foods].sort((a, b) => b.protein - a.protein)[0];
  const favouriteMeal = [...foods].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  )[0];
  return FoodStorySchema.parse({
    period: input.period,
    periodLabel: input.periodLabel,
    differentFoods: foods.length,
    topProteinFood: topProteinFood?.name ?? null,
    favouriteMeal: favouriteMeal?.name ?? null,
    longestStreakDays: input.longestStreakDays,
    khelWins: input.completedKhelScores.filter((score) => score > 0).length,
    buddyName: input.buddyName,
    buddyStageName: input.buddyStageName,
  });
}
