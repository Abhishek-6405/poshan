import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorldService } from './world.service';
import { KhelService } from './khel.service';
import { WorldController } from './world.controller';
import { BuddyRoomService } from './buddy-room.service';
@Module({
  imports: [JwtModule.register({})],
  providers: [WorldService, KhelService, BuddyRoomService, JwtAuthGuard],
  controllers: [WorldController],
  exports: [WorldService],
})
export class WorldModule {}
