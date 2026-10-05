import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { EngagementModule } from '../engagement/engagement.module';
import { MealsModule } from '../meals/meals.module';
import { MetabolismModule } from '../metabolism/metabolism.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { WorldModule } from '../world/world.module';

@Module({
  imports: [
    JwtModule.register({}),
    MealsModule,
    EngagementModule,
    MetabolismModule,
    WorldModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService, JwtAuthGuard],
})
export class DashboardModule {}
