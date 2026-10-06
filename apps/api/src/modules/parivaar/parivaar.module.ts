import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../../prisma/prisma.module';
import { FoodStoryController } from './food-story.controller';
import { FoodStoryService } from './food-story.service';
import { ParivaarController } from './parivaar.controller';
import { ParivaarService } from './parivaar.service';

@Module({
  imports: [PrismaModule, JwtModule.register({})],
  controllers: [ParivaarController, FoodStoryController],
  providers: [ParivaarService, FoodStoryService],
  exports: [ParivaarService],
})
export class ParivaarModule {}
