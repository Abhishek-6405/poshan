import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { EngagementModule } from '../engagement/engagement.module';
import { AiModule } from '../ai/ai.module';
import { FoodsModule } from '../foods/foods.module';
import { RecipesModule } from '../recipes/recipes.module';
import { MealsController } from './meals.controller';
import { MealsService } from './meals.service';

@Module({
  imports: [
    JwtModule.register({}),
    FoodsModule,
    RecipesModule,
    EngagementModule,
    AiModule,
  ],
  controllers: [MealsController],
  providers: [MealsService, JwtAuthGuard],
  exports: [MealsService],
})
export class MealsModule {}
