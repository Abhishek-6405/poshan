import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { AiModule } from './modules/ai/ai.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { EngagementModule } from './modules/engagement/engagement.module';
import { FoodsModule } from './modules/foods/foods.module';
import { MealsModule } from './modules/meals/meals.module';
import { MetabolismModule } from './modules/metabolism/metabolism.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { ParivaarModule } from './modules/parivaar/parivaar.module';
import { PlanningModule } from './modules/planning/planning.module';
import { RecipesModule } from './modules/recipes/recipes.module';
import { UsersModule } from './modules/users/users.module';
import { WeightModule } from './modules/weight/weight.module';
import { PrismaModule } from './prisma/prisma.module';
import { WorldModule } from './modules/world/world.module';

const GLOBAL_REQUEST_LIMIT =
  process.env.POSHAN_AI_TEST_MOCK === '1' ? 1000 : 100;

@Module({
  imports: [
    PrismaModule,
    WorldModule,
    AuthModule,
    AiModule,
    UsersModule,
    OnboardingModule,
    ParivaarModule,
    PlanningModule,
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
        limit: GLOBAL_REQUEST_LIMIT,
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
