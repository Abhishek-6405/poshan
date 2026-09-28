import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FoodsController } from './foods.controller';
import { FoodsService } from './foods.service';
import { OpenFoodFactsClient } from './open-food-facts.client';

@Module({
  imports: [JwtModule.register({})],
  controllers: [FoodsController],
  providers: [FoodsService, OpenFoodFactsClient, JwtAuthGuard],
})
export class FoodsModule {}
