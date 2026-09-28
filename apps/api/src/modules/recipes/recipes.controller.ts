import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  CreateRecipeRequestSchema,
  UpdateRecipeRequestSchema,
  type CreateRecipeRequest,
  type UpdateRecipeRequest,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecipesService } from './recipes.service';

@Controller('recipes')
@UseGuards(JwtAuthGuard)
export class RecipesController {
  constructor(private readonly recipesService: RecipesService) {}

  @Get()
  list(@CurrentUser() user: AuthRequestUser) {
    return this.recipesService.list(user.userId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(CreateRecipeRequestSchema))
    body: CreateRecipeRequest,
  ) {
    return this.recipesService.create(user.userId, body);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.recipesService.get(user.userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateRecipeRequestSchema))
    body: UpdateRecipeRequest,
  ) {
    return this.recipesService.update(user.userId, id, body);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.recipesService.remove(user.userId, id);
  }
}
