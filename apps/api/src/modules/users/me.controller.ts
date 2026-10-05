import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import {
  CreateGoalRequestSchema,
  UpdateProfileRequestSchema,
  UpdateSettingsRequestSchema,
  UpdateBuddyRequestSchema,
  type UpdateBuddyRequest,
  type CreateGoalRequest,
  type UpdateProfileRequest,
  type UpdateSettingsRequest,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersService } from './users.service';

/** GET /me itself lives in AuthController and merges in UsersService.getMeDetails. */
@Controller('me')
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(private readonly usersService: UsersService) {}

  @Get('stats')
  stats(@CurrentUser() user: AuthRequestUser) {
    return this.usersService.stats(user.userId);
  }

  @Patch('buddy')
  buddy(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(UpdateBuddyRequestSchema))
    body: UpdateBuddyRequest,
  ) {
    return this.usersService.updateBuddy(user.userId, body);
  }

  @Get('export')
  exportData(@CurrentUser() user: AuthRequestUser) {
    return this.usersService.exportData(user.userId);
  }

  @Delete()
  deleteAccount(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(z.object({ confirm: z.literal(true) })))
    body: { confirm: true },
  ) {
    return this.usersService.deleteAccount(user.userId, body.confirm);
  }

  @Patch('profile')
  updateProfile(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(UpdateProfileRequestSchema))
    body: UpdateProfileRequest,
  ) {
    return this.usersService.updateProfile(user.userId, body);
  }

  @Patch('settings')
  updateSettings(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(UpdateSettingsRequestSchema))
    body: UpdateSettingsRequest,
  ) {
    return this.usersService.updateSettings(user.userId, body);
  }

  @Post('goals')
  createGoal(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(CreateGoalRequestSchema))
    body: CreateGoalRequest,
  ) {
    return this.usersService.createGoal(user.userId, body);
  }

  @Get('goals')
  listGoals(@CurrentUser() user: AuthRequestUser) {
    return this.usersService.listGoals(user.userId);
  }
}
