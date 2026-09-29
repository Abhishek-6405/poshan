import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MetabolismService } from './metabolism.service';

@Controller('metabolism')
@UseGuards(JwtAuthGuard)
export class MetabolismController {
  constructor(private readonly metabolism: MetabolismService) {}

  @Post('recalculate')
  @HttpCode(200)
  async recalculate(@CurrentUser() user: AuthRequestUser) {
    return { weekly: await this.metabolism.recalculate(user.userId) };
  }

  @Get('history')
  history(@CurrentUser() user: AuthRequestUser) {
    return this.metabolism.history(user.userId);
  }
}
