import { JwtService } from '@nestjs/jwt';
import { AuthProvider } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash } from 'node:crypto';
import { LEGAL_DOCUMENT_VERSION, RegisterRequestSchema } from '@poshan/shared';
import { AuthService } from './auth.service';
import { PrismaService } from '../../prisma/prisma.service';
import { StubOtpProvider } from './otp/stub-otp.provider';

jest.mock('argon2', () => ({
  hash: jest.fn(async (value: string) => `hashed:${value}`),
  verify: jest.fn(
    async (hash: string, value: string) => hash === `hashed:${value}`,
  ),
}));

describe('AuthService', () => {
  it('requires the current Terms/Privacy version and age/guardian attestation', () => {
    const account = { email: 'person@example.com', password: 'secret123' };
    expect(RegisterRequestSchema.safeParse(account).success).toBe(false);
    expect(
      RegisterRequestSchema.safeParse({
        ...account,
        legalAccepted: true,
        legalDocumentVersion: 'old-version',
        ageGuardianConsent: true,
      }).success,
    ).toBe(false);
    expect(
      RegisterRequestSchema.safeParse({
        ...account,
        legalAccepted: true,
        legalDocumentVersion: LEGAL_DOCUMENT_VERSION,
        ageGuardianConsent: false,
      }).success,
    ).toBe(false);
  });

  const prisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    otpChallenge: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  };

  const jwtService = {
    signAsync: jest.fn(async () => 'access.jwt.token'),
  };

  const otpProvider = new StubOtpProvider();
  let service: AuthService;

  const baseUser = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'test@example.com',
    phoneE164: null,
    passwordHash: 'hashed:secret123',
    authProvider: AuthProvider.EMAIL,
    googleSub: null,
    emailVerifiedAt: new Date(),
    phoneVerifiedAt: null,
    gentleMode: false,
    doctorSupervised: false,
    consentHealthAt: null,
    legalDocumentVersion: 'draft-2026-10-14-v1',
    legalAcceptedAt: new Date(),
    ageGuardianConsentAt: new Date(),
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    profile: {
      id: '22222222-2222-2222-2222-222222222222',
      userId: '11111111-1111-1111-1111-111111111111',
      displayName: 'Test User',
      dateOfBirth: null,
      heightCm: null,
      sex: null,
      activityLevel: null,
      dietType: null,
      language: 'EN' as const,
      timezone: 'Asia/Kolkata',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-min-32-characters!!';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-min-32-characters!';
    process.env.JWT_ACCESS_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = '30d';

    prisma.refreshToken.create.mockResolvedValue({ id: 'rt1' });
    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
      otpProvider,
    );
  });

  it('registers a new email user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue(baseUser);

    const result = await service.register({
      email: 'test@example.com',
      password: 'secret123',
      displayName: 'Test User',
      legalAccepted: true,
      legalDocumentVersion: 'draft-2026-10-14-v1',
      ageGuardianConsent: true,
    });

    expect(argon2.hash).toHaveBeenCalledWith('secret123');
    expect(result.user.email).toBe('test@example.com');
    expect(result.accessToken).toBe('access.jwt.token');
    expect(result.refreshToken).toBeTruthy();
    expect(prisma.refreshToken.create).toHaveBeenCalled();
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          legalDocumentVersion: 'draft-2026-10-14-v1',
          legalAcceptedAt: expect.any(Date),
          ageGuardianConsentAt: expect.any(Date),
        }),
      }),
    );
  });

  it('logs in with valid credentials', async () => {
    prisma.user.findUnique.mockResolvedValue(baseUser);

    const result = await service.login({
      email: 'test@example.com',
      password: 'secret123',
    });

    expect(result.user.id).toBe(baseUser.id);
    expect(result.accessToken).toBe('access.jwt.token');
  });

  it('rejects wrong password', async () => {
    prisma.user.findUnique.mockResolvedValue(baseUser);
    (argon2.verify as jest.Mock).mockResolvedValueOnce(false);

    await expect(
      service.login({
        email: 'test@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toThrow('Invalid email or password');
  });

  it('rotates refresh tokens', async () => {
    const raw = 'raw-refresh-token';
    const tokenHash = createHash('sha256').update(raw).digest('hex');

    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'old-rt',
      userId: baseUser.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      user: baseUser,
    });
    prisma.refreshToken.update.mockResolvedValue({ id: 'old-rt' });

    const result = await service.refresh(raw);

    expect(prisma.refreshToken.update).toHaveBeenCalledWith({
      where: { id: 'old-rt' },
      data: { revokedAt: expect.any(Date) },
    });
    expect(result.refreshToken).toBeTruthy();
    expect(result.refreshToken).not.toBe(raw);
    expect(prisma.refreshToken.create).toHaveBeenCalled();
  });

  it('logs out by revoking the refresh token', async () => {
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.logout('some-refresh');

    expect(result).toEqual({ ok: true });
    expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
  });
});
