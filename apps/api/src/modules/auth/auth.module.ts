import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { OTP_PROVIDER } from './otp/otp-provider.interface';
import { StubOtpProvider } from './otp/stub-otp.provider';
import { Msg91OtpProvider } from './otp/msg91-otp.provider';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [JwtModule.register({}), UsersModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuthGuard,
    StubOtpProvider,
    Msg91OtpProvider,
    {
      provide: OTP_PROVIDER,
      // Development default: terminal stub. Swap to Msg91OtpProvider later.
      useExisting: StubOtpProvider,
    },
  ],
  exports: [AuthService, JwtAuthGuard, JwtModule],
})
export class AuthModule {}
