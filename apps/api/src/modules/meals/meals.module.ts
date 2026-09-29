import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { EngagementModule } from '../engagement/engagement.module';
import { FoodsModule } from '../foods/foods.module';
import { RecipesModule } from '../recipes/recipes.module';
import { MealsController } from './meals.controller';
import { MealsService } from './meals.service';
import { MEAL_TEXT_PARSER } from './parser/meal-text-parser.interface';
import { RuleBasedMealTextParser } from './parser/rule-based-meal-text.parser';

@Module({
  imports: [
    JwtModule.register({}),
    FoodsModule,
    RecipesModule,
    EngagementModule,
  ],
  controllers: [MealsController],
  providers: [
    MealsService,
    JwtAuthGuard,
    RuleBasedMealTextParser,
    // Rule-based for now; a smarter parser can be swapped in here later.
    { provide: MEAL_TEXT_PARSER, useExisting: RuleBasedMealTextParser },
  ],
  exports: [MealsService],
})
export class MealsModule {}
