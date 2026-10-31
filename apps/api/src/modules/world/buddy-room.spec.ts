import { BuddyAppearanceSchema } from '@poshan/shared';
import { BuddyRoomService } from './buddy-room.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('Buddy room privacy', () => {
  it('rejects health data in a public visitor appearance', () => {
    expect(
      BuddyAppearanceSchema.safeParse({
        buddyName: 'Kela ji',
        buddyType: 'KELA',
        clothes: [],
        weightKg: 60,
      }).success,
    ).toBe(false);
  });
  it('queries only the owner logs and shared-family cosmetics without writing rewards', async () => {
    const prisma = {
      mealLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'meal',
            loggedAt: new Date(),
            items: [{ nameSnapshot: 'Roti', iconSnapshot: 'flatbread' }],
          },
        ]),
      },
      waterLog: { findMany: jest.fn().mockResolvedValue([]) },
      stepLog: { findMany: jest.fn().mockResolvedValue([]) },
      streak: { findMany: jest.fn().mockResolvedValue([{ currentCount: 7 }]) },
      parivaarMember: {
        findMany: jest.fn().mockResolvedValue([
          {
            user: {
              companion: { buddyName: 'Kela ji', buddyType: 'KELA' },
              inventory: [
                {
                  item: { code: 'buddy-cap', slot: 'hat', color: '#D34463' },
                },
              ],
            },
          },
        ]),
      },
    };
    const room = await new BuddyRoomService(
      prisma as unknown as PrismaService,
    ).context('owner');
    expect(prisma.mealLog.findMany.mock.calls).toMatchObject([
      [{ where: { userId: 'owner', deletedAt: null } }],
    ]);
    expect(prisma.parivaarMember.findMany.mock.calls).toMatchObject([
      [{ where: { parivaar: { members: { some: { userId: 'owner' } } } } }],
    ]);
    expect(room.visitors).toEqual([
      {
        buddyName: 'Kela ji',
        buddyType: 'KELA',
        clothes: [{ code: 'buddy-cap', slot: 'hat', color: '#D34463' }],
      },
    ]);
    expect(Object.keys(room.visitors[0]).sort()).toEqual([
      'buddyName',
      'buddyType',
      'clothes',
    ]);
    expect(room.meals[0].food).toEqual({ name: 'Roti', iconId: 'flatbread' });
    expect(room.streak).toBe(7);
  });
});
