import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { KhelSession } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import {
  WORLD_RULES,
  ThaliThemeSchema,
  bestThaliScores,
  themeMatchesFood,
  type ThaliTheme,
  hasCompleteFoodMacros,
  GameFoodSchema,
  MissionSchema,
  cappedReward,
  comparisonWinner,
  katoriGrams,
  matchesDiet,
  puzzleOrdinal,
  scoreThali,
  sumSnapshots,
  thaliMission,
  type GameAnswer,
  type GameFood,
  type GameKind,
  type GameView,
} from '@poshan/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { getKatoriSize } from '../../common/katori-preference';
import { toDbDate } from '../../common/local-date';
import { WorldService, type WorldTx } from './world.service';

const PortionSchema = GameFoodSchema.required({
  calories: true,
  protein: true,
  carbs: true,
  fat: true,
});
type Portion = z.infer<typeof PortionSchema>;
const PayloadSchema = z.object({
  theme: ThaliThemeSchema.default('CLASSIC'),
  rounds: z
    .array(
      z.object({
        metric: z.enum(['calories', 'protein']),
        left: PortionSchema,
        right: PortionSchema,
      }),
    )
    .default([]),
  foods: z.array(PortionSchema).default([]),
  mission: MissionSchema.nullable().default(null),
  question: z.string().default(''),
  choices: z.array(z.string()).default([]),
  correct: z.number().int().default(0),
  explanation: z.string().default(''),
  ordinal: z.number().default(0),
});
const AnswersSchema = z.array(
  z.object({
    round: z.number(),
    choice: z.number().optional(),
    winner: z.number().optional(),
    text: z.string(),
  }),
);

@Injectable()
export class KhelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly world: WorldService,
  ) {}

  async start(
    userId: string,
    kind: GameKind,
    theme: ThaliTheme = 'CLASSIC',
  ): Promise<GameView> {
    const { date, now, timezone } = await this.world.context(userId);
    const size = await getKatoriSize(this.prisma, userId);
    const session = await this.world.withUser(userId, async (tx) => {
      if (kind === 'PUZZLE') {
        const existing = await tx.khelSession.findUnique({
          where: { userId_dailyKey: { userId, dailyKey: `puzzle:${date}` } },
        });
        if (existing) return existing;
        const puzzles = await tx.dailyPuzzle.findMany({
          orderBy: { ordinal: 'asc' },
        });
        const puzzle = puzzles[puzzleOrdinal(now, timezone, puzzles.length)];
        if (!puzzle) throw new BadRequestException('Please seed daily puzzles');
        const payload = PayloadSchema.parse({
          question: puzzle.question,
          choices: puzzle.choices,
          correct: puzzle.answer,
          explanation: puzzle.explanation,
          ordinal: puzzle.ordinal + 1,
        });
        return tx.khelSession.create({
          data: {
            userId,
            kind,
            localDate: toDbDate(date),
            dailyKey: `puzzle:${date}`,
            payload,
          },
        });
      }
      const existing = await tx.khelSession.findFirst({
        where: { userId, kind, localDate: toDbDate(date), completedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      if (existing) {
        if (
          kind !== 'THALI' ||
          now.getTime() - existing.createdAt.getTime() < 60000
        )
          return existing;
        await tx.khelSession.update({
          where: { id: existing.id },
          data: { completedAt: now },
        });
      }
      const profile = await tx.userProfile.findUnique({ where: { userId } });
      const rows = await tx.food.findMany({
        where: {
          deletedAt: null,
          isIndian: true,
          ownerId: null,
          nutrients: { isNot: null },
        },
        include: { nutrients: true, servingUnits: true },
      });
      const foods: Portion[] = rows
        .filter(
          (food) =>
            matchesDiet(food, profile?.dietType ?? 'NON_VEGETARIAN') &&
            (kind !== 'THALI' || themeMatchesFood(food, theme)),
        )
        .flatMap((food) => {
          const unit =
            food.servingUnits.find(
              (entry) => entry.isDefault && entry.name !== 'pack',
            ) ?? food.servingUnits.find((entry) => entry.name === 'g');
          if (!unit || !hasCompleteFoodMacros(food.nutrients)) return [];
          const grams =
            unit.name === 'katori'
              ? katoriGrams(unit.gramsPerUnit, size)
              : unit.gramsPerUnit *
                (unit.name === 'g' || unit.name === 'ml' ? 100 : 1);
          const factor = grams / 100;
          const n = food.nutrients;
          return [
            {
              id: food.id,
              name: food.nameEn,
              nameHi: food.nameHi,
              nameMr: food.nameMr,
              unit:
                unit.name === 'g' || unit.name === 'ml'
                  ? `100 ${unit.name}`
                  : `1 ${unit.name}`,
              grams,
              calories: n.energyKcal * factor,
              protein: n.proteinG * factor,
              carbs: n.carbsG * factor,
              fat: n.fatG * factor,
              vegetable: food.vegetableColors.length > 0,
              unverified: !food.isVerified,
              dataStatus: food.dataStatus,
              sourceName: food.sourceName,
              sourceCode: food.sourceCode,
            },
          ];
        });
      if (foods.length < 4)
        throw new BadRequestException(
          'Please seed enough foods for your diet first',
        );
      let payload;
      if (kind === 'WHICH_MORE') {
        const rounds = Array.from({ length: 10 }, (_, index) => {
          const leftIndex = randomInt(foods.length);
          let rightIndex = randomInt(foods.length - 1);
          if (rightIndex >= leftIndex) rightIndex++;
          return {
            metric:
              index % 2 === 0 ? ('calories' as const) : ('protein' as const),
            left: foods[leftIndex],
            right: foods[rightIndex],
          };
        });
        payload = PayloadSchema.parse({ rounds });
      } else {
        const target = await tx.macroTarget.findFirst({
          where: { userId },
          orderBy: { weekStartDate: 'desc' },
        });
        if (!target)
          throw new BadRequestException('Please finish onboarding first');
        payload = PayloadSchema.parse({
          foods,
          mission: thaliMission(target),
          theme,
        });
      }
      return tx.khelSession.create({
        data: { userId, kind, localDate: toDbDate(date), payload },
      });
    });
    return this.withBests(session, session.completedAt !== null);
  }

  async bestScores(userId: string) {
    const rows = await this.prisma.$queryRaw<
      { theme: string; score: number }[]
    >`
      SELECT COALESCE("payload"->>'theme', 'CLASSIC') AS "theme", MAX("score") AS "score"
      FROM "KhelSession"
      WHERE "userId" = ${userId} AND "kind" = 'THALI' AND "completedAt" IS NOT NULL
      GROUP BY COALESCE("payload"->>'theme', 'CLASSIC')
    `;
    return bestThaliScores(
      rows.map((row) => ({ score: row.score, payload: { theme: row.theme } })),
    );
  }

  private async withBests(
    session: KhelSession,
    reveal: boolean,
  ): Promise<GameView> {
    return {
      ...this.view(session, reveal),
      bestScores:
        session.kind === 'THALI'
          ? await this.bestScores(session.userId)
          : undefined,
    };
  }

  async get(userId: string, id: string): Promise<GameView> {
    const session = await this.prisma.khelSession.findFirst({
      where: { id, userId },
    });
    if (!session) throw new NotFoundException('Game not found');
    return this.withBests(session, session.completedAt !== null);
  }

  private view(session: KhelSession, reveal: boolean): GameView {
    const payload = PayloadSchema.parse(session.payload),
      answers = AnswersSchema.parse(session.answers);
    const kind = session.kind as GameKind;
    const round =
      kind === 'WHICH_MORE'
        ? Math.min(9, Math.max(0, answers.length - (reveal ? 1 : 0)))
        : 0;
    const pair = payload.rounds[round];
    let foods: GameFood[] =
      kind === 'THALI' ? payload.foods : pair ? [pair.left, pair.right] : [];
    if (kind === 'WHICH_MORE' && !reveal)
      foods = foods.map((food) => ({
        id: food.id,
        name: food.name,
        unit: food.unit,
        nameHi: food.nameHi,
        nameMr: food.nameMr,
        grams: food.grams,
        vegetable: food.vegetable,
        unverified: food.unverified,
        dataStatus: food.dataStatus,
        sourceName: food.sourceName,
        sourceCode: food.sourceCode,
      }));
    const question =
      kind === 'PUZZLE'
        ? payload.question
        : kind === 'THALI'
          ? 'Build a balanced lunch thali'
          : `Which has more ${pair?.metric === 'protein' ? 'protein' : 'calories'}?`;
    const last = answers[answers.length - 1];
    return {
      id: session.id,
      kind,
      theme: payload.theme,
      round,
      rounds: kind === 'WHICH_MORE' ? 10 : 1,
      score: session.score,
      coins: session.coins,
      completed: session.completedAt !== null,
      question,
      foods,
      choices: payload.choices,
      mission: payload.mission,
      endsAt:
        kind === 'THALI'
          ? new Date(session.createdAt.getTime() + 60000).toISOString()
          : null,
      feedback: reveal ? (last?.text ?? null) : null,
      share:
        kind === 'PUZZLE' && session.completedAt
          ? `Poshan Daily Puzzle #${payload.ordinal}\n${session.localDate.toISOString().slice(0, 10)}\n${session.score ? '■ Solved' : '□ Tried'}\nOne food-smart break. No personal data.`
          : null,
    };
  }

  async answer(
    userId: string,
    id: string,
    body: GameAnswer,
  ): Promise<GameView> {
    const session = await this.world.withUser(userId, async (tx) => {
      const current = await tx.khelSession.findFirst({ where: { id, userId } });
      if (!current) throw new NotFoundException('Game not found');
      if (current.completedAt) return current;
      const { date, now } = await this.world.context(userId);
      if (current.localDate.toISOString().slice(0, 10) !== date)
        throw new BadRequestException(
          'This game belongs to an earlier day. Start today’s game.',
        );
      const payload = PayloadSchema.parse(current.payload),
        answers = AnswersSchema.parse(current.answers);
      let score = current.score,
        complete = false;
      if (current.kind === 'WHICH_MORE') {
        if (
          body.round === undefined ||
          body.choice === undefined ||
          body.choice > 2
        )
          throw new BadRequestException('Choose a side or about the same');
        if (body.round < answers.length) return current;
        if (body.round !== answers.length)
          throw new BadRequestException('Answer the current round first');
        const pair = payload.rounds[body.round];
        if (!pair) throw new BadRequestException('Round not found');
        const winner = comparisonWinner(
          pair.left[pair.metric],
          pair.right[pair.metric],
        );
        const correct = body.choice === winner;
        if (correct) score++;
        const unit = pair.metric === 'calories' ? 'kcal' : 'g protein';
        const text = `${correct ? 'Correct!' : 'Nice try!'} ${pair.left.name}: about ${Math.round(pair.left[pair.metric])} ${unit}; ${pair.right.name}: about ${Math.round(pair.right[pair.metric])} ${unit}. Portions and recipes can vary. Neither food is good or bad.`;
        answers.push({ round: body.round, choice: body.choice, winner, text });
        complete = answers.length === 10;
      } else if (current.kind === 'PUZZLE') {
        if (body.choice === undefined || body.choice >= payload.choices.length)
          throw new BadRequestException('Pick an answer');
        score = body.choice === payload.correct ? 1 : 0;
        complete = true;
        answers.push({
          round: 0,
          choice: body.choice,
          winner: payload.correct,
          text: `${score ? 'You got it!' : 'A little food fact to take away:'} ${payload.explanation}`,
        });
      } else {
        if (!body.items || !payload.mission)
          throw new BadRequestException('Build your thali first');
        if (
          new Set(body.items.map((item) => item.foodId)).size !==
          body.items.length
        )
          throw new BadRequestException('Adjust one portion per food');
        const selections = body.items.map((item) => {
          const food = payload.foods.find((entry) => entry.id === item.foodId);
          if (!food)
            throw new BadRequestException('Pick foods offered in this mission');
          return { food, quantity: item.quantity };
        });
        const totals = sumSnapshots(
          selections.map(({ food, quantity }) => ({
            grams: food.grams * quantity,
            energyKcal: food.calories * quantity,
            proteinG: food.protein * quantity,
            carbsG: food.carbs * quantity,
            fatG: food.fat * quantity,
          })),
        );
        const timedOut = now.getTime() > current.createdAt.getTime() + 60000;
        score = timedOut
          ? 0
          : scoreThali(
              totals,
              payload.mission,
              selections.length,
              selections.some((entry) => entry.food.vegetable),
            );
        complete = true;
        answers.push({
          round: 0,
          text: timedOut
            ? 'Time’s up! You can try another balanced plate.'
            : score === 30
              ? 'A balanced thali! Grains, protein and vegetables make a lovely team.'
              : `About ${Math.round(totals.energyKcal)} kcal and ${Math.round(totals.proteinG)} g protein. Aim for enough food, a protein source, vegetables and some fat. Smaller is not the goal.`,
        });
      }
      let coins = 0;
      if (complete)
        coins = await this.rewardGame(
          tx,
          userId,
          date,
          current.id,
          current.kind,
          score,
        );
      return tx.khelSession.update({
        where: { id },
        data: { answers, score, coins, completedAt: complete ? now : null },
      });
    });
    return this.withBests(session, true);
  }

  private async rewardGame(
    tx: WorldTx,
    userId: string,
    date: string,
    id: string,
    kind: string,
    score: number,
  ): Promise<number> {
    const finished = await tx.khelSession.count({
      where: { userId, localDate: toDbDate(date), completedAt: { not: null } },
    });
    const amount = cappedReward(
      finished,
      WORLD_RULES.rewardedGames,
      kind === 'WHICH_MORE'
        ? score * 10
        : kind === 'PUZZLE'
          ? score * 15
          : score,
    );
    await this.world.earn(tx, userId, date, `game:${id}`, amount, 'GAME');
    if (
      finished < WORLD_RULES.rewardedGames &&
      score > 0 &&
      randomInt(3) === 0
    ) {
      const cards = await tx.swapCard.findMany({ orderBy: { code: 'asc' } });
      const card = cards.length ? cards[randomInt(cards.length)] : null;
      if (card)
        await tx.userSwapCard.upsert({
          where: { userId_cardId: { userId, cardId: card.id } },
          update: {},
          create: { userId, cardId: card.id },
        });
    }
    return amount;
  }
}
