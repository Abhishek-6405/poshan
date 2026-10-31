import { Injectable } from '@nestjs/common';
import { BuddyRoomContextSchema, type BuddyRoomContext } from '@poshan/shared';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class BuddyRoomService {
  constructor(private readonly prisma: PrismaService) {}

  async context(userId: string): Promise<BuddyRoomContext> {
    const now = new Date();
    const recent = { gte: new Date(now.getTime() - 48 * 3600000), lte: now };
    const [meals, water, steps, streaks, members] = await Promise.all([
      this.prisma.mealLog.findMany({
        where: { userId, deletedAt: null, loggedAt: recent },
        select: {
          id: true,
          loggedAt: true,
          items: {
            orderBy: { createdAt: 'asc' },
            take: 1,
            select: { nameSnapshot: true, iconSnapshot: true },
          },
        },
        orderBy: { loggedAt: 'desc' },
        take: 20,
      }),
      this.prisma.waterLog.findMany({
        where: { userId, loggedAt: recent },
        select: { id: true, loggedAt: true },
        orderBy: { loggedAt: 'desc' },
        take: 30,
      }),
      this.prisma.stepLog.findMany({
        where: { userId, updatedAt: recent, steps: { gte: 8000 } },
        select: { id: true, localDate: true, updatedAt: true },
        take: 3,
      }),
      this.prisma.streak.findMany({
        where: { userId },
        select: { currentCount: true },
      }),
      this.prisma.parivaarMember.findMany({
        where: {
          userId: { not: userId },
          user: { deletedAt: null },
          parivaar: { members: { some: { userId } } },
        },
        select: {
          user: {
            select: {
              companion: { select: { buddyName: true, buddyType: true } },
              inventory: {
                where: {
                  equipped: true,
                  item: { slot: { in: ['outfit', 'hat', 'accessory'] } },
                },
                select: {
                  item: { select: { code: true, slot: true, color: true } },
                },
              },
            },
          },
        },
        take: 24,
      }),
    ]);
    return BuddyRoomContextSchema.parse({
      meals: meals
        .filter((meal) => meal.items.length)
        .map((meal) => ({
          id: meal.id,
          at: meal.loggedAt.toISOString(),
          food: {
            name: meal.items[0].nameSnapshot,
            iconId: meal.items[0].iconSnapshot,
          },
        })),
      water: water.map((log) => ({
        id: log.id,
        at: log.loggedAt.toISOString(),
      })),
      walks: steps.map((log) => ({
        id: log.id,
        at: `${log.localDate.toISOString().slice(0, 10)}T00:00:00`,
      })),
      streak: Math.max(0, ...streaks.map((streak) => streak.currentCount)),
      visitors: Array.from(
        new Map(
          members
            .filter((member) => member.user.companion)
            .map((member) => {
              const buddy = member.user.companion!;
              const appearance = {
                ...buddy,
                clothes: member.user.inventory.map((row) => row.item),
              };
              return [JSON.stringify(appearance), appearance];
            }),
        ).values(),
      ),
    });
  }
}
