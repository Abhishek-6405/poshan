import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MeController } from './me.controller';
import { UsersService } from './users.service';

@Module({
  // JwtModule + guard are provided here (not imported from AuthModule) to avoid a circular import.
  imports: [JwtModule.register({})],
  controllers: [MeController],
  providers: [UsersService, JwtAuthGuard],
  exports: [UsersService],
})
export class UsersModule {}
