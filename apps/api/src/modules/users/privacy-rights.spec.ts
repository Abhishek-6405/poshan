import { UsersService } from './users.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('User privacy rights', () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
  };
  let users: UsersService;

  beforeEach(() => {
    jest.clearAllMocks();
    users = new UsersService(prisma as unknown as PrismaService);
  });

  it('exports the current user’s own account and legal-consent data', async () => {
    const userId = '11111111-1111-1111-1111-111111111111';
    const exported = {
      id: userId,
      email: 'person@example.com',
      legalDocumentVersion: 'draft-2026-10-14-v1',
      legalAcceptedAt: new Date('2026-10-14T12:00:00Z'),
      ageGuardianConsentAt: new Date('2026-10-14T12:00:00Z'),
      profile: { dateOfBirth: new Date('2010-01-01T00:00:00Z') },
      mealLogs: [{ items: [{ nameSnapshot: 'Poha' }] }],
    };
    prisma.user.findUnique
      .mockResolvedValueOnce({ id: userId, deletedAt: null })
      .mockResolvedValueOnce(exported);

    await expect(users.exportData(userId)).resolves.toBe(exported);
    expect(prisma.user.findUnique).toHaveBeenNthCalledWith(1, {
      where: { id: userId },
    });
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
  });

  it('requires explicit confirmation and deletes only the authenticated user', async () => {
    const userId = '22222222-2222-2222-2222-222222222222';
    await expect(users.deleteAccount(userId, false)).rejects.toThrow(
      'Confirm account deletion',
    );
    expect(prisma.user.delete).not.toHaveBeenCalled();

    prisma.user.findUnique.mockResolvedValue({ id: userId, deletedAt: null });
    prisma.user.delete.mockResolvedValue({ id: userId });
    await expect(users.deleteAccount(userId, true)).resolves.toEqual({
      ok: true,
    });
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: userId } });
  });
});
