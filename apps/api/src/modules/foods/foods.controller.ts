import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  AddFavoriteRequestSchema,
  BarcodeSchema,
  FoodSearchQuerySchema,
  MyFoodInputSchema,
  type MyFoodInput,
  type AddFavoriteRequest,
  type FoodSearchQuery,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RecipesService } from '../recipes/recipes.service';
import { FoodsService } from './foods.service';

@Controller('foods')
@UseGuards(JwtAuthGuard)
export class FoodsController {
  constructor(
    private readonly foodsService: FoodsService,
    private readonly recipesService: RecipesService,
  ) {}

  @Get('search')
  async search(
    @CurrentUser() user: AuthRequestUser,
    @Query(new ZodValidationPipe(FoodSearchQuerySchema)) query: FoodSearchQuery,
  ) {
    const [foods, recipes] = await Promise.all([
      this.foodsService.search(user.userId, query),
      this.recipesService.searchOwn(user.userId, query.q),
    ]);
    return { ...foods, recipes };
  }

  @Get('favorites')
  listFavorites(@CurrentUser() user: AuthRequestUser) {
    return this.foodsService.listFavorites(user.userId);
  }

  @Post('favorites')
  addFavorite(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(AddFavoriteRequestSchema))
    body: AddFavoriteRequest,
  ) {
    return this.foodsService.addFavorite(user.userId, body.foodId);
  }

  @Delete('favorites/:foodId')
  removeFavorite(
    @CurrentUser() user: AuthRequestUser,
    @Param('foodId', new ParseUUIDPipe()) foodId: string,
  ) {
    return this.foodsService.removeFavorite(user.userId, foodId);
  }

  @Get('barcode/:code')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  lookupBarcode(
    @CurrentUser() user: AuthRequestUser,
    @Param('code', new ZodValidationPipe(BarcodeSchema)) code: string,
  ) {
    return this.foodsService.lookupBarcode(user.userId, code);
  }

  @Get('mine')
  listOwn(@CurrentUser() user: AuthRequestUser) {
    return this.foodsService.listOwn(user.userId);
  }

  @Post('mine')
  createOwn(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(MyFoodInputSchema)) body: MyFoodInput,
  ) {
    return this.foodsService.saveOwn(user.userId, body);
  }

  @Patch('mine/:id')
  editOwn(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(MyFoodInputSchema)) body: MyFoodInput,
  ) {
    return this.foodsService.saveOwn(user.userId, body, id);
  }

  @Delete('mine/:id')
  deleteOwn(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.foodsService.deleteOwn(user.userId, id);
  }

  @Get('history')
  history(@CurrentUser() user: AuthRequestUser) {
    return this.foodsService.history(user.userId);
  }

  @Get(':id')
  getById(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.foodsService.getById(user.userId, id);
  }
}
