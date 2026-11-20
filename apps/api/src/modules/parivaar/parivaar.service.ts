import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  canCreateParivaar,
  canJoinParivaar,
  canSendParivaarCheer,
  CreateParivaarSchema,
  DAILY_PARIVAAR_CHEER_LIMIT,
  FamilyHighScoresSchema,
  isTeamQuestComplete,
  JoinParivaarSchema,
  MAX_PARIVAAR_MEMBERS,
  MAX_PARIVAARS_PER_USER,
  ParivaarListSchema,
  PARIVAAR_CHEERS,
  SendParivaarCheerSchema,
  VoteParivaarQuestSchema,
  type TeamQuestMetric,
} from '@poshan/shared';
import { Prisma } from '@prisma/client';
import { localDateOf } from '@poshan/shared';
import { fromDbDate, toDbDate } from '../../common/local-date';
import { getUserTimezone } from '../../common/user-timezone';
import { PrismaService } from '../../prisma/prisma.service';

type MemberView = {
  userId: string;
  displayName: string;
  buddyName: string;
  buddyType: string;
  currentStreak: number;
  checkInDays: number;
  checkInTicks: boolean[];
  questTicks: boolean[];
};

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function weekStart(date: string): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  const daysSinceMonday = (value.getUTCDay() + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

@Injectable()
export class ParivaarService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const groups = await this.prisma.parivaar.findMany({
      where: { members: { some: { userId } } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: MAX_PARIVAARS_PER_USER,
    });
    const items = await Promise.all(
      groups.map(({ id }) => this.getGroup(userId, id)),
    );
    return ParivaarListSchema.parse({ groups: items });
  }

  async create(userId: string, input: unknown) {
    const { name } = CreateParivaarSchema.parse(input);
    const created = await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      const memberGroupCount = await tx.parivaarMember.count({
        where: { userId },
      });
      if (!canCreateParivaar(memberGroupCount)) {
        throw new BadRequestException(
          `You can belong to up to ${MAX_PARIVAARS_PER_USER} Parivaars.`,
        );
      }
      const parivaar = await tx.parivaar.create({
        data: { name, ownerId: userId, inviteCode: this.newInviteCode() },
        select: { id: true },
      });
      await tx.parivaarMember.create({
        data: { parivaarId: parivaar.id, userId },
      });
      return parivaar;
    });
    return this.getGroup(userId, created.id);
  }

  async join(userId: string, input: unknown) {
    const parsed = JoinParivaarSchema.parse(input);
    const code = parsed.code.toUpperCase();
    const joined = await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      const parivaar = await tx.parivaar.findUnique({
        where: { inviteCode: code },
        select: { id: true },
      });
      if (!parivaar) throw new NotFoundException('Invite code not found.');
      const existing = await tx.parivaarMember.findUnique({
        where: { parivaarId_userId: { parivaarId: parivaar.id, userId } },
        select: { id: true },
      });
      if (existing) return parivaar;
      const [memberGroupCount, memberCount] = await Promise.all([
        tx.parivaarMember.count({ where: { userId } }),
        tx.parivaarMember.count({ where: { parivaarId: parivaar.id } }),
      ]);
      if (!canCreateParivaar(memberGroupCount)) {
        throw new BadRequestException(
          `You can belong to up to ${MAX_PARIVAARS_PER_USER} Parivaars.`,
        );
      }
      await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Parivaar" WHERE "id" = ${parivaar.id} FOR UPDATE
      `;
      const lockedMemberCount = await tx.parivaarMember.count({
        where: { parivaarId: parivaar.id },
      });
      if (!canJoinParivaar(lockedMemberCount)) {
        throw new BadRequestException(
          `A Parivaar can have up to ${MAX_PARIVAAR_MEMBERS} members.`,
        );
      }
      if (memberCount >= MAX_PARIVAAR_MEMBERS) {
        throw new BadRequestException(
          `A Parivaar can have up to ${MAX_PARIVAAR_MEMBERS} members.`,
        );
      }
      await tx.parivaarMember.create({
        data: { parivaarId: parivaar.id, userId },
      });
      return parivaar;
    });
    return this.getGroup(userId, joined.id);
  }

  async getGroup(userId: string, parivaarId: string) {
    const group = await this.prisma.parivaar.findFirst({
      where: { id: parivaarId, members: { some: { userId } } },
      select: { id: true, name: true, ownerId: true, inviteCode: true },
    });
    if (!group) throw new NotFoundException('Parivaar not found.');

    const ownerTimezone = await getUserTimezone(this.prisma, group.ownerId);
    const today = localDateOf(new Date(), ownerTimezone);
    const start = weekStart(today);
    const nextStart = addDays(start, 7);
    const weeklyQuest = await this.ensureWeeklyQuest(group.id, start);
    const members = await this.prisma.parivaarMember.findMany({
      where: { parivaarId },
      orderBy: { joinedAt: 'asc' },
      select: {
        id: true,
        userId: true,
        user: {
          select: {
            profile: { select: { displayName: true, timezone: true } },
            companion: { select: { buddyName: true, buddyType: true } },
            streaks: {
              where: { kind: 'logging' },
              select: { currentCount: true },
              take: 1,
            },
          },
        },
      },
    });
    const template = await this.prisma.teamQuestTemplate.findUnique({
      where: { code: weeklyQuest.questCode },
      select: {
        code: true,
        title: true,
        metric: true,
        targetDays: true,
        rewardCoins: true,
        rewardXp: true,
      },
    });
    if (!template) throw new BadRequestException('Team quest seed is missing.');

    const memberViews = await Promise.all(
      members.map(async (member): Promise<MemberView> => {
        const timezone = member.user.profile?.timezone ?? ownerTimezone;
        const memberToday = localDateOf(new Date(), timezone);
        const dates = Array.from({ length: 7 }, (_, index) =>
          addDays(start, index),
        );
        const facts = await this.activityFacts(
          member.userId,
          dates,
          template.metric,
          timezone,
        );
        const checkInTicks = facts.map(
          (fact, index) => dates[index] <= memberToday && fact.checkedIn,
        );
        const questTicks = facts.map(
          (fact, index) => dates[index] <= memberToday && fact.questDone,
        );
        const tickRows = dates.map((date, index) => ({
          weeklyQuestId: weeklyQuest.id,
          memberId: member.id,
          localDate: toDbDate(date),
          completed: questTicks[index],
        }));
        await this.prisma.parivaarQuestTick.createMany({
          data: tickRows,
          skipDuplicates: true,
        });
        for (const row of tickRows) {
          await this.prisma.parivaarQuestTick.updateMany({
            where: {
              weeklyQuestId: row.weeklyQuestId,
              memberId: row.memberId,
              localDate: row.localDate,
            },
            data: { completed: row.completed },
          });
        }
        return {
          userId: member.userId,
          displayName:
            member.user.profile?.displayName?.trim() || 'Parivaar member',
          buddyName: member.user.companion?.buddyName || 'Mango ji',
          buddyType: member.user.companion?.buddyType || 'MANGO',
          currentStreak: member.user.streaks[0]?.currentCount ?? 0,
          checkInDays: checkInTicks.filter(Boolean).length,
          checkInTicks,
          questTicks,
        };
      }),
    );

    const completed = isTeamQuestComplete(
      memberViews.map((member) => member.questTicks),
      template.targetDays,
    );
    if (completed && !weeklyQuest.completedAt) {
      await this.prisma.$transaction(async (tx) => {
        const rewarded = await tx.parivaarWeeklyQuest.updateMany({
          where: { id: weeklyQuest.id, completedAt: null },
          data: { completedAt: new Date() },
        });
        if (rewarded.count) {
          await tx.coinLedger.createMany({
            data: members.map((member) => ({
              userId: member.userId,
              amount: template.rewardCoins,
              xpEarned: template.rewardXp,
              reason: 'PARIVAAR_TEAM_QUEST',
              eventKey: `parivaar-team-quest:${weeklyQuest.id}`,
              localDate: toDbDate(today),
            })),
            skipDuplicates: true,
          });
        }
      });
    }

    const nextQuestVotes = await this.prisma.parivaarQuestVote.groupBy({
      by: ['questCode'],
      where: { parivaarId, weekStart: toDbDate(nextStart) },
      _count: { _all: true },
    });
    const templates = await this.prisma.teamQuestTemplate.findMany({
      select: { code: true, title: true },
      orderBy: { code: 'asc' },
    });
    const myVote = await this.prisma.parivaarQuestVote.findUnique({
      where: {
        parivaarId_userId_weekStart: {
          parivaarId,
          userId,
          weekStart: toDbDate(nextStart),
        },
      },
      select: { questCode: true },
    });
    const cheers = await this.prisma.parivaarCheer.findMany({
      where: { parivaarId },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: {
        kind: true,
        createdAt: true,
        fromUser: { select: { profile: { select: { displayName: true } } } },
        toUser: { select: { profile: { select: { displayName: true } } } },
      },
    });
    return {
      id: group.id,
      name: group.name,
      inviteCode: group.inviteCode,
      ownerId: group.ownerId,
      isOwner: group.ownerId === userId,
      members: memberViews,
      quest: {
        code: template.code,
        title: template.title,
        targetDays: template.targetDays,
        completed: Boolean(weeklyQuest.completedAt) || completed,
        rewardCoins: template.rewardCoins,
        rewardXp: template.rewardXp,
      },
      nextQuests: templates.map((quest) => ({
        ...quest,
        votes:
          nextQuestVotes.find((vote) => vote.questCode === quest.code)?._count
            ._all ?? 0,
      })),
      myNextQuestVote: myVote?.questCode ?? null,
      recentCheers: cheers.map((cheer) => ({
        fromName:
          cheer.fromUser.profile?.displayName?.trim() || 'Parivaar member',
        toName: cheer.toUser.profile?.displayName?.trim() || 'Parivaar member',
        kind: cheer.kind,
        createdAt: cheer.createdAt.toISOString(),
      })),
    };
  }

  async leave(userId: string, parivaarId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      const group = await tx.parivaar.findFirst({
        where: { id: parivaarId, members: { some: { userId } } },
        select: { ownerId: true },
      });
      if (!group) throw new NotFoundException('Parivaar not found.');
      const member = await tx.parivaarMember.findUnique({
        where: { parivaarId_userId: { parivaarId, userId } },
        select: { id: true },
      });
      if (!member)
        throw new NotFoundException('Parivaar membership not found.');
      const remaining = await tx.parivaarMember.findMany({
        where: { parivaarId, userId: { not: userId } },
        orderBy: { joinedAt: 'asc' },
        select: { userId: true },
      });
      if (group.ownerId === userId && remaining.length) {
        await tx.parivaar.update({
          where: { id: parivaarId },
          data: { ownerId: remaining[0].userId },
        });
      } else if (group.ownerId === userId && !remaining.length) {
        await tx.parivaar.delete({ where: { id: parivaarId } });
        return;
      }
      await tx.parivaarMember.delete({ where: { id: member.id } });
    });
    return { ok: true };
  }

  async removeMember(
    ownerId: string,
    parivaarId: string,
    memberUserId: string,
  ) {
    if (ownerId === memberUserId)
      throw new BadRequestException('The owner cannot remove themselves.');
    const group = await this.prisma.parivaar.findFirst({
      where: { id: parivaarId, ownerId },
      select: { id: true },
    });
    if (!group)
      throw new ForbiddenException('Only the owner can remove members.');
    const deleted = await this.prisma.parivaarMember.deleteMany({
      where: { parivaarId, userId: memberUserId },
    });
    if (!deleted.count)
      throw new NotFoundException('Parivaar member not found.');
    return { ok: true };
  }

  async sendCheer(userId: string, parivaarId: string, input: unknown) {
    const body = SendParivaarCheerSchema.parse(input);
    const membership = await this.prisma.parivaarMember.findUnique({
      where: { parivaarId_userId: { parivaarId, userId } },
      select: { id: true },
    });
    if (!membership) throw new NotFoundException('Parivaar not found.');
    if (body.toUserId === userId)
      throw new BadRequestException('Choose another member to cheer.');
    const recipient = await this.prisma.parivaarMember.findUnique({
      where: {
        parivaarId_userId: { parivaarId, userId: body.toUserId },
      },
      select: { id: true },
    });
    if (!recipient) throw new NotFoundException('Parivaar member not found.');
    const today = localDateOf(
      new Date(),
      await getUserTimezone(this.prisma, userId),
    );
    await this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, userId);
      const sentToday = await tx.parivaarCheer.count({
        where: { fromUserId: userId, localDate: toDbDate(today) },
      });
      if (!canSendParivaarCheer(sentToday)) {
        throw new BadRequestException(
          `You can send up to ${DAILY_PARIVAAR_CHEER_LIMIT} cheers a day.`,
        );
      }
      await tx.parivaarCheer.create({
        data: {
          parivaarId,
          fromUserId: userId,
          toUserId: body.toUserId,
          kind: body.kind,
          localDate: toDbDate(today),
        },
      });
    });
    return {
      ok: true,
      text: PARIVAAR_CHEERS.find((cheer) => cheer.code === body.kind)?.text,
    };
  }

  async vote(userId: string, parivaarId: string, input: unknown) {
    const { questCode } = VoteParivaarQuestSchema.parse(input);
    const group = await this.memberGroup(userId, parivaarId);
    const timezone = await getUserTimezone(this.prisma, group.ownerId);
    const today = localDateOf(new Date(), timezone);
    const start = addDays(weekStart(today), 7);
    const template = await this.prisma.teamQuestTemplate.findUnique({
      where: { code: questCode },
      select: { code: true },
    });
    if (!template) throw new BadRequestException('Choose a team quest.');
    await this.prisma.parivaarQuestVote.upsert({
      where: {
        parivaarId_userId_weekStart: {
          parivaarId,
          userId,
          weekStart: toDbDate(start),
        },
      },
      update: { questCode },
      create: { parivaarId, userId, weekStart: toDbDate(start), questCode },
    });
    return this.getGroup(userId, parivaarId);
  }

  async familyHighScores(userId: string) {
    const today = localDateOf(
      new Date(),
      await getUserTimezone(this.prisma, userId),
    );
    const start = weekStart(today);
    const memberships = await this.prisma.parivaarMember.findMany({
      where: { userId },
      select: {
        parivaar: {
          select: {
            name: true,
            members: {
              select: {
                userId: true,
                user: {
                  select: { profile: { select: { displayName: true } } },
                },
              },
            },
          },
        },
      },
      take: MAX_PARIVAARS_PER_USER,
    });
    const scores = (
      await Promise.all(
        memberships.map(async ({ parivaar }) => {
          const users = parivaar.members.map((member) => member.userId);
          const rows = await this.prisma.khelSession.findMany({
            where: {
              userId: { in: users },
              completedAt: { not: null },
              score: { gt: 0 },
              localDate: {
                gte: toDbDate(start),
                lte: toDbDate(today),
              },
            },
            orderBy: [{ score: 'desc' }, { completedAt: 'desc' }],
            take: 5,
            select: {
              score: true,
              kind: true,
              user: { select: { profile: { select: { displayName: true } } } },
            },
          });
          return rows.map((row) => ({
            groupName: parivaar.name,
            memberName:
              row.user.profile?.displayName?.trim() || 'Parivaar member',
            gameName:
              row.kind === 'THALI'
                ? 'Thali Challenge'
                : row.kind === 'WHICH_MORE'
                  ? 'Which has more?'
                  : 'Daily Puzzle',
            score: row.score,
          }));
        }),
      )
    )
      .flat()
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    return FamilyHighScoresSchema.parse({ scores });
  }

  private async memberGroup(userId: string, parivaarId: string) {
    const group = await this.prisma.parivaar.findFirst({
      where: { id: parivaarId, members: { some: { userId } } },
      select: { id: true, ownerId: true },
    });
    if (!group) throw new NotFoundException('Parivaar not found.');
    return group;
  }

  private async ensureWeeklyQuest(parivaarId: string, start: string) {
    let quest = await this.prisma.parivaarWeeklyQuest.findUnique({
      where: {
        parivaarId_weekStart: { parivaarId, weekStart: toDbDate(start) },
      },
    });
    if (quest) return quest;
    const templates = await this.prisma.teamQuestTemplate.findMany({
      select: { code: true },
      orderBy: { code: 'asc' },
    });
    if (!templates.length)
      throw new BadRequestException('Please run the world seed first.');
    const votes = await this.prisma.parivaarQuestVote.groupBy({
      by: ['questCode'],
      where: { parivaarId, weekStart: toDbDate(start) },
      _count: { _all: true },
    });
    const voteCounts = new Map(
      votes.map((vote) => [vote.questCode, vote._count._all]),
    );
    const sortedVotes = [...templates].sort(
      (a, b) =>
        (voteCounts.get(b.code) ?? 0) - (voteCounts.get(a.code) ?? 0) ||
        a.code.localeCompare(b.code),
    );
    const preferred = sortedVotes[0];
    const questCode =
      (voteCounts.get(preferred.code) ?? 0) > 0
        ? preferred.code
        : templates[
            Math.floor(Date.parse(`${start}T00:00:00Z`) / 86400000) %
              templates.length
          ].code;
    try {
      quest = await this.prisma.parivaarWeeklyQuest.create({
        data: { parivaarId, questCode, weekStart: toDbDate(start) },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        quest = await this.prisma.parivaarWeeklyQuest.findUniqueOrThrow({
          where: {
            parivaarId_weekStart: { parivaarId, weekStart: toDbDate(start) },
          },
        });
      } else throw error;
    }
    return quest;
  }

  private async activityFacts(
    userId: string,
    dates: string[],
    metric: TeamQuestMetric,
    timezone: string,
  ) {
    const first = dates[0];
    const last = dates[dates.length - 1];
    const [meals, targets, waterLogs] = await Promise.all([
      this.prisma.mealLog.findMany({
        // Team quests reward real-time logging; back-filled meals don't count.
        where: {
          userId,
          deletedAt: null,
          isBackfilled: false,
          localDate: { gte: toDbDate(first), lte: toDbDate(last) },
          items: { some: {} },
        },
        select: {
          localDate: true,
          mealType: true,
          items: { select: { proteinG: true } },
        },
      }),
      metric === 'PROTEIN'
        ? this.prisma.macroTarget.findMany({
            where: { userId, weekStartDate: { lte: toDbDate(last) } },
            orderBy: { weekStartDate: 'desc' },
            select: { weekStartDate: true, proteinG: true },
          })
        : Promise.resolve([] as { weekStartDate: Date; proteinG: number }[]),
      metric === 'WATER'
        ? this.prisma.waterLog.findMany({
            where: {
              userId,
              loggedAt: {
                gte: new Date(`${addDays(first, -1)}T00:00:00.000Z`),
                lt: new Date(`${addDays(last, 2)}T00:00:00.000Z`),
              },
            },
            select: { amountMl: true, loggedAt: true },
          })
        : Promise.resolve([] as { amountMl: number; loggedAt: Date }[]),
    ]);
    return dates.map((date) => {
      const dayMeals = meals.filter(
        (meal) => fromDbDate(meal.localDate) === date,
      );
      const checkedIn = dayMeals.length > 0;
      let questDone = false;
      if (metric === 'BREAKFAST') {
        questDone = dayMeals.some((meal) => meal.mealType === 'BREAKFAST');
      } else if (metric === 'PROTEIN') {
        const protein = dayMeals.reduce(
          (sum, meal) =>
            sum +
            meal.items.reduce((subtotal, item) => subtotal + item.proteinG, 0),
          0,
        );
        const target = targets.find(
          (entry) => fromDbDate(entry.weekStartDate) <= date,
        );
        questDone = Boolean(target && protein >= target.proteinG);
      } else {
        questDone =
          waterLogs
            .filter((log) => localDateOf(log.loggedAt, timezone) === date)
            .reduce((sum, log) => sum + log.amountMl, 0) >= 2000;
      }
      return { checkedIn, questDone };
    });
  }

  private async lockUser(tx: Prisma.TransactionClient, userId: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "User" WHERE "id" = ${userId} AND "deletedAt" IS NULL FOR UPDATE
    `;
    if (!rows.length) throw new NotFoundException('User not found.');
  }

  private newInviteCode(): string {
    return randomBytes(6).toString('hex').toUpperCase();
  }
}
