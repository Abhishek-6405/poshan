import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  GoogleLoginRequestSchema,
  LoginRequestSchema,
  OtpRequestSchema,
  OtpVerifyRequestSchema,
  RegisterRequestSchema,
  type AuthTokensResponse,
  type GoogleLoginRequest,
  type LoginRequest,
  type OtpRequest,
  type OtpVerifyRequest,
  type RegisterRequest,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import {
  CurrentUser,
  type AuthRequestUser,
} from './decorators/current-user.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

export function resolveE2eAuthLimit(
  environment: NodeJS.ProcessEnv,
): number | undefined {
  const configuredLimit = environment.E2E_AUTH_LIMIT;
  if (configuredLimit === undefined) return undefined;
  if (environment.NODE_ENV === 'production') {
    throw new Error('E2E_AUTH_LIMIT is not allowed in production.');
  }
  if (environment.NODE_ENV !== 'test') return undefined;

  const limit = Number(configuredLimit);
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new Error('E2E_AUTH_LIMIT must be a positive integer.');
  }
  return limit;
}

const E2E_AUTH_LIMIT = resolveE2eAuthLimit(process.env);

@Controller()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
  ) {}

  @Post('auth/register')
  @Throttle({ default: { limit: E2E_AUTH_LIMIT ?? 5, ttl: 60_000 } })
  async register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(body);
    this.setRefreshCookie(res, result.refreshToken!);
    return this.publicAuthPayload(result);
  }

  @Post('auth/login')
  @HttpCode(200)
  @Throttle({ default: { limit: E2E_AUTH_LIMIT ?? 10, ttl: 60_000 } })
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body);
    this.setRefreshCookie(res, result.refreshToken!);
    return this.publicAuthPayload(result);
  }

  @Post('auth/google')
  @HttpCode(200)
  @Throttle({ default: { limit: E2E_AUTH_LIMIT ?? 10, ttl: 60_000 } })
  async google(
    @Body(new ZodValidationPipe(GoogleLoginRequestSchema))
    body: GoogleLoginRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.loginWithGoogle(body);
    this.setRefreshCookie(res, result.refreshToken!);
    return this.publicAuthPayload(result);
  }

  @Post('auth/otp/request')
  @HttpCode(200)
  @Throttle({ default: { limit: E2E_AUTH_LIMIT ?? 5, ttl: 60_000 } })
  requestOtp(
    @Body(new ZodValidationPipe(OtpRequestSchema)) body: OtpRequest,
  ) {
    return this.authService.requestOtp(body);
  }

  @Post('auth/otp/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: E2E_AUTH_LIMIT ?? 10, ttl: 60_000 } })
  async verifyOtp(
    @Body(new ZodValidationPipe(OtpVerifyRequestSchema)) body: OtpVerifyRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.verifyOtp(body);
    this.setRefreshCookie(res, result.refreshToken!);
    return this.publicAuthPayload(result);
  }

  @Post('auth/refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: E2E_AUTH_LIMIT ?? 30, ttl: 60_000 } })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const fromCookie = (
      req.cookies as Record<string, string> | undefined
    )?.[this.authService.refreshCookieName];
    const fromBody =
      typeof req.body?.refreshToken === 'string'
        ? req.body.refreshToken
        : undefined;
    const raw = fromCookie ?? fromBody;
    if (!raw) {
      throw new UnauthorizedException('Missing refresh token');
    }

    const result = await this.authService.refresh(raw);
    this.setRefreshCookie(res, result.refreshToken!);
    return this.publicAuthPayload(result);
  }

  @Post('auth/logout')
  @HttpCode(200)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const fromCookie = (
      req.cookies as Record<string, string> | undefined
    )?.[this.authService.refreshCookieName];
    const fromBody =
      typeof req.body?.refreshToken === 'string'
        ? req.body.refreshToken
        : undefined;
    await this.authService.logout(fromCookie ?? fromBody);
    this.clearRefreshCookie(res);
    return { ok: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: AuthRequestUser) {
    const base = await this.authService.getMe(user.userId);
    const details = await this.usersService.getMeDetails(user.userId);
    return { ...base, ...details };
  }

  private publicAuthPayload(result: AuthTokensResponse) {
    // Refresh token is delivered via httpOnly cookie for the web app.
    return {
      user: result.user,
      accessToken: result.accessToken,
    };
  }

  private setRefreshCookie(res: Response, refreshToken: string): void {
    const isProd = process.env.NODE_ENV === 'production';
    res.cookie(this.authService.refreshCookieName, refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: isProd ? 'strict' : 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(this.authService.refreshCookieName, {
      httpOnly: true,
      path: '/',
    });
  }
}
