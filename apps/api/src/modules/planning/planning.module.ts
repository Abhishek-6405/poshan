import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MealsModule } from '../meals/meals.module';
import { WorldModule } from '../world/world.module';
import { PlanningController } from './planning.controller';
import { PlanningService } from './planning.service';
@Module({
  imports: [JwtModule.register({}), MealsModule, WorldModule],
  providers: [PlanningService],
  controllers: [PlanningController],
})
export class PlanningModule {}
