import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MetabolismController } from './metabolism.controller';
import { MetabolismService } from './metabolism.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [MetabolismController],
  providers: [MetabolismService, JwtAuthGuard],
  exports: [MetabolismService],
})
export class MetabolismModule {}
