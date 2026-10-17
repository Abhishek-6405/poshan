import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthProvider, type User, type UserProfile } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomInt, randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import type {
  AuthTokensResponse,
  AuthUser,
  GoogleLoginRequest,
  LoginRequest,
  OtpRequest,
  OtpRequestResponse,
  OtpVerifyRequest,
  RegisterRequest,
} from '@poshan/shared';
import { LEGAL_DOCUMENT_VERSION } from '@poshan/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { OTP_PROVIDER, type OtpProvider } from './otp/otp-provider.interface';

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const REFRESH_COOKIE_NAME = 'poshan_refresh';

type UserWithProfile = User & { profile: UserProfile | null };

@Injectable()
export class AuthService {
  private readonly googleClient: OAuth2Client;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Inject(OTP_PROVIDER) private readonly otpProvider: OtpProvider,
  ) {
    this.googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
  }

  get refreshCookieName(): string {
    return REFRESH_COOKIE_NAME;
  }

  async register(input: RegisterRequest): Promise<AuthTokensResponse> {
    if (
      input.legalDocumentVersion !== LEGAL_DOCUMENT_VERSION ||
      input.legalAccepted !== true ||
      input.ageGuardianConsent !== true
    ) {
      throw new BadRequestException(
        'Legal and age/guardian consent is required',
      );
    }
    const existing = await this.prisma.user.findUnique({
      where: { email: input.email },
    });
    if (existing && !existing.deletedAt) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await argon2.hash(input.password);
    const acceptedAt = new Date();
    const user = await this.prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        authProvider: AuthProvider.EMAIL,
        emailVerifiedAt: new Date(),
        legalDocumentVersion: input.legalDocumentVersion,
        legalAcceptedAt: acceptedAt,
        ageGuardianConsentAt: acceptedAt,
        profile: {
          create: {
            displayName:
              input.displayName ?? input.email.split('@')[0] ?? 'Friend',
          },
        },
      },
      include: { profile: true },
    });

    return this.issueSession(user);
  }

  async login(input: LoginRequest): Promise<AuthTokensResponse> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: { profile: true },
    });

    if (!user || user.deletedAt || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await argon2.verify(user.passwordHash, input.password);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.issueSession(user);
  }

  async loginWithGoogle(
    input: GoogleLoginRequest,
  ): Promise<AuthTokensResponse> {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      throw new BadRequestException(
        'Google login is not configured (missing GOOGLE_CLIENT_ID)',
      );
    }

    let email: string | undefined;
    let googleSub: string;
    let displayName: string | undefined;

    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: input.idToken,
        audience: clientId,
      });
      const payload = ticket.getPayload();
      if (!payload?.sub) {
        throw new UnauthorizedException('Invalid Google token');
      }
      googleSub = payload.sub;
      email = payload.email?.toLowerCase();
      displayName = payload.name;
    } catch {
      throw new UnauthorizedException('Invalid Google token');
    }

    let user = await this.prisma.user.findUnique({
      where: { googleSub },
      include: { profile: true },
    });

    if (!user && email) {
      user = await this.prisma.user.findUnique({
        where: { email },
        include: { profile: true },
      });
      if (user && !user.deletedAt) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: {
            googleSub,
            authProvider: AuthProvider.GOOGLE,
            emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
          },
          include: { profile: true },
        });
      }
    }

    if (!user || user.deletedAt) {
      user = await this.prisma.user.create({
        data: {
          email: email ?? null,
          googleSub,
          authProvider: AuthProvider.GOOGLE,
          emailVerifiedAt: email ? new Date() : null,
          profile: {
            create: {
              displayName: displayName ?? email?.split('@')[0] ?? 'Friend',
            },
          },
        },
        include: { profile: true },
      });
    }

    return this.issueSession(user);
  }

  async requestOtp(input: OtpRequest): Promise<OtpRequestResponse> {
    const code = randomInt(100000, 1000000).toString();
    const codeHash = await argon2.hash(code);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await this.prisma.otpChallenge.create({
      data: {
        phoneE164: input.phoneE164,
        codeHash,
        maxAttempts: OTP_MAX_ATTEMPTS,
        expiresAt,
      },
    });

    await this.otpProvider.sendOtp({ phoneE164: input.phoneE164, code });

    return {
      ok: true,
      expiresInSec: Math.floor(OTP_TTL_MS / 1000),
    };
  }

  async verifyOtp(input: OtpVerifyRequest): Promise<AuthTokensResponse> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: {
        phoneE164: input.phoneE164,
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!challenge) {
      throw new UnauthorizedException('No active code for this phone number');
    }

    if (challenge.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Code expired. Request a new one.');
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      throw new UnauthorizedException('Too many attempts. Request a new code.');
    }

    const matches = await argon2.verify(challenge.codeHash, input.code);
    if (!matches) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Invalid code');
    }

    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date() },
    });

    let user = await this.prisma.user.findUnique({
      where: { phoneE164: input.phoneE164 },
      include: { profile: true },
    });

    if (!user || user.deletedAt) {
      user = await this.prisma.user.create({
        data: {
          phoneE164: input.phoneE164,
          authProvider: AuthProvider.PHONE,
          phoneVerifiedAt: new Date(),
          profile: {
            create: {
              displayName: input.phoneE164,
            },
          },
        },
        include: { profile: true },
      });
    } else if (!user.phoneVerifiedAt) {
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: { phoneVerifiedAt: new Date() },
        include: { profile: true },
      });
    }

    return this.issueSession(user);
  }

  async refresh(rawRefreshToken: string): Promise<AuthTokensResponse> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Missing refresh token');
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { profile: true } } },
    });

    if (
      !stored ||
      stored.revokedAt ||
      stored.expiresAt.getTime() < Date.now() ||
      stored.user.deletedAt
    ) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Rotate: revoke current, issue a new pair.
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    return this.issueSession(stored.user);
  }

  async logout(rawRefreshToken: string | undefined): Promise<{ ok: true }> {
    if (rawRefreshToken) {
      const tokenHash = this.hashToken(rawRefreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }

  async getMe(userId: string): Promise<{ user: AuthUser }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException('User not found');
    }
    return { user: this.toAuthUser(user) };
  }

  private async issueSession(
    user: UserWithProfile,
  ): Promise<AuthTokensResponse> {
    const expiresIn = process.env.JWT_ACCESS_EXPIRES_IN ?? '15m';
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id },
      {
        secret: process.env.JWT_ACCESS_SECRET,
        expiresIn: expiresIn as `${number}m`,
      },
    );

    const rawRefresh = randomBytes(48).toString('base64url');
    const tokenHash = this.hashToken(rawRefresh);
    const expiresAt = this.refreshExpiryDate();

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    return {
      user: this.toAuthUser(user),
      accessToken,
      refreshToken: rawRefresh,
    };
  }

  private toAuthUser(user: UserWithProfile): AuthUser {
    return {
      id: user.id,
      email: user.email,
      phoneE164: user.phoneE164,
      authProvider: user.authProvider,
      displayName: user.profile?.displayName ?? null,
      gentleMode: user.gentleMode,
    };
  }

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  private refreshExpiryDate(): Date {
    const raw = process.env.JWT_REFRESH_EXPIRES_IN ?? '30d';
    const match = /^(\d+)([dhms])$/.exec(raw);
    const amount = match ? Number(match[1]) : 30;
    const unit = match?.[2] ?? 'd';
    const ms =
      unit === 'd'
        ? amount * 24 * 60 * 60 * 1000
        : unit === 'h'
          ? amount * 60 * 60 * 1000
          : unit === 'm'
            ? amount * 60 * 1000
            : amount * 1000;
    return new Date(Date.now() + ms);
  }
}
