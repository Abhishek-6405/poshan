import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BuddySettingsSchema, katoriGrams, KATORI_GRAMS } from '@poshan/shared';
import { UsersService } from './users.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('Buddy defaults and preferences', () => {
  it('keeps existing users on Mango in the additive migration', () => {
    const sql = readFileSync(
      path.resolve(
        __dirname,
        '../../../prisma/migrations/20261003072137_buddy_and_katori_preferences/migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain("DEFAULT 'MANGO'");
    expect(sql).toContain("DEFAULT 'Mango ji'");
    expect(sql).not.toMatch(/DROP /);
    expect(BuddySettingsSchema.parse({})).toEqual({
      buddyType: 'MANGO',
      buddyName: 'Mango ji',
    });
  });
  it('changing the buddy does not reset XP or stage', async () => {
    const companion = {
      buddyType: 'KELA',
      buddyName: 'Kela ji',
      xp: 140,
      stage: 2,
      mood: 'happy',
    };
    const prisma = {
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'user', deletedAt: null }),
      },
      companionState: {
        upsert: jest.fn().mockResolvedValue(companion),
      },
    };
    await new UsersService(prisma as unknown as PrismaService).updateBuddy(
      'user',
      { buddyType: 'KELA', buddyName: 'Kela ji' },
    );
    expect(prisma.companionState.upsert).toHaveBeenCalledWith({
      where: { userId: 'user' },
      update: { buddyType: 'KELA', buddyName: 'Kela ji' },
      create: { userId: 'user', buddyType: 'KELA', buddyName: 'Kela ji' },
    });
  });
  it('uses 100 / 150 / 200 g for standard katoris', () => {
    expect(KATORI_GRAMS).toEqual({ SMALL: 100, MEDIUM: 150, LARGE: 200 });
    expect(katoriGrams(150, 'SMALL')).toBe(100);
    expect(katoriGrams(150, 'MEDIUM')).toBe(150);
    expect(katoriGrams(150, 'LARGE')).toBe(200);
  });
  it('keeps food-specific density and medium defaults', () => {
    expect(katoriGrams(120, 'SMALL')).toBe(80);
    expect(katoriGrams(120, 'LARGE')).toBe(160);
    expect(katoriGrams(120)).toBe(120);
  });
});
