import { Module } from '@nestjs/common';
import { EngagementService } from './engagement.service';
import { WorldModule } from '../world/world.module';

@Module({
  imports: [WorldModule],
  providers: [EngagementService],
  exports: [EngagementService],
})
export class EngagementModule {}
