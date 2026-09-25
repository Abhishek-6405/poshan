import { Injectable, Logger } from '@nestjs/common';
import type { OtpProvider, SendOtpInput } from './otp-provider.interface';

/**
 * Development OTP provider: prints the code to the API terminal.
 * Does not send SMS.
 */
@Injectable()
export class StubOtpProvider implements OtpProvider {
  readonly name = 'stub';
  private readonly logger = new Logger(StubOtpProvider.name);

  async sendOtp(input: SendOtpInput): Promise<void> {
    this.logger.log(
      `[DEV OTP] phone=${input.phoneE164} code=${input.code} (not sent via SMS)`,
    );
  }
}
