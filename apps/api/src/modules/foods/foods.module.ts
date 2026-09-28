import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecipesModule } from '../recipes/recipes.module';
import { FoodsController } from './foods.controller';
import { FoodsService } from './foods.service';
import { OpenFoodFactsClient } from './open-food-facts.client';

@Module({
  imports: [JwtModule.register({}), RecipesModule],
  controllers: [FoodsController],
  providers: [FoodsService, OpenFoodFactsClient, JwtAuthGuard],
  exports: [FoodsService],
})
export class FoodsModule {}
