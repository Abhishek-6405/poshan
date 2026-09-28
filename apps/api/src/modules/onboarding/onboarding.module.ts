import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersModule } from '../users/users.module';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

@Module({
  imports: [JwtModule.register({}), UsersModule],
  controllers: [OnboardingController],
  providers: [OnboardingService, JwtAuthGuard],
})
export class OnboardingModule {}
