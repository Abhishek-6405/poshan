import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { EngagementModule } from '../engagement/engagement.module';
import { WeightController } from './weight.controller';
import { WeightService } from './weight.service';

@Module({
  imports: [JwtModule.register({}), EngagementModule],
  controllers: [WeightController],
  providers: [WeightService, JwtAuthGuard],
})
export class WeightModule {}
