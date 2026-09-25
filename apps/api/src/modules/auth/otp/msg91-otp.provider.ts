import { Injectable, Logger } from '@nestjs/common';
import type { OtpProvider, SendOtpInput } from './otp-provider.interface';

/**
 * MSG91 SMS provider placeholder.
 * Wire MSG91_AUTH_KEY / MSG91_TEMPLATE_ID / MSG91_SENDER_ID when ready,
 * then register this class instead of StubOtpProvider in AuthModule.
 */
@Injectable()
export class Msg91OtpProvider implements OtpProvider {
  readonly name = 'msg91';
  private readonly logger = new Logger(Msg91OtpProvider.name);

  async sendOtp(_input: SendOtpInput): Promise<void> {
    this.logger.warn(
      'Msg91OtpProvider is not configured yet. Use StubOtpProvider in development.',
    );
    throw new Error('MSG91 OTP provider is not configured');
  }
}
