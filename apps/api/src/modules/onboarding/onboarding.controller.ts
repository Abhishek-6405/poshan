import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  OnboardingCompleteRequestSchema,
  type OnboardingCompleteRequest,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OnboardingService } from './onboarding.service';

@Controller('onboarding')
@UseGuards(JwtAuthGuard)
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  @Post('complete')
  @HttpCode(200)
  complete(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(OnboardingCompleteRequestSchema))
    body: OnboardingCompleteRequest,
  ) {
    return this.onboardingService.complete(user.userId, body);
  }
}
