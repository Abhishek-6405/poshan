import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecipesController } from './recipes.controller';
import { RecipesService } from './recipes.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [RecipesController],
  providers: [RecipesService, JwtAuthGuard],
  exports: [RecipesService],
})
export class RecipesModule {}
