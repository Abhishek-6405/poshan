import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { FoodStoryService } from './food-story.service';

@Controller('stories')
@UseGuards(JwtAuthGuard)
export class FoodStoryController {
  constructor(private readonly stories: FoodStoryService) {}

  @Get('history')
  history(@CurrentUser() user: AuthRequestUser) {
    return this.stories.history(user.userId);
  }

  @Get(':period')
  get(
    @CurrentUser() user: AuthRequestUser,
    @Param('period') period: string,
    @Query('start') start?: string,
  ) {
    return this.stories.get(user.userId, period, start);
  }
}
