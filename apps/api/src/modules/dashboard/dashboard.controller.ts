import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('today')
  today(@CurrentUser() user: AuthRequestUser) {
    return this.dashboard.today(user.userId);
  }

  @Get('weekly-summary')
  weeklySummary(@CurrentUser() user: AuthRequestUser) {
    return this.dashboard.weeklySummary(user.userId);
  }
}
