import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { EngagementModule } from './modules/engagement/engagement.module';
import { FoodsModule } from './modules/foods/foods.module';
import { MealsModule } from './modules/meals/meals.module';
import { MetabolismModule } from './modules/metabolism/metabolism.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { RecipesModule } from './modules/recipes/recipes.module';
import { UsersModule } from './modules/users/users.module';
import { WeightModule } from './modules/weight/weight.module';
import { PrismaModule } from './prisma/prisma.module';
import { WorldModule } from './modules/world/world.module';

@Module({
  imports: [
    PrismaModule,
    WorldModule,
    AuthModule,
    UsersModule,
    OnboardingModule,
    FoodsModule,
    RecipesModule,
    MealsModule,
    WeightModule,
    EngagementModule,
    MetabolismModule,
    DashboardModule,
    ThrottlerModule.forRoot([
      {
        // Global soft limit; auth routes set tighter @Throttle overrides.
        ttl: 60_000,
        limit: 100,
      },
    ]),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
