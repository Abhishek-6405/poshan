import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CreateMealRequestSchema,
  LocalDateSchema,
  LogAgainRequestSchema,
  MealRangeQuerySchema,
  ParseMealTextRequestSchema,
  SetDayStatusRequestSchema,
  UpdateMealRequestSchema,
  type CreateMealRequest,
  type LogAgainRequest,
  type MealRangeQuery,
  type ParseMealTextRequest,
  type SetDayStatusRequest,
  type UpdateMealRequest,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MealsService } from './meals.service';

@Controller('meals')
@UseGuards(JwtAuthGuard)
export class MealsController {
  constructor(private readonly meals: MealsService) {}

  @Patch('day/:date')
  setDayStatus(
    @CurrentUser() user: AuthRequestUser,
    @Param('date', new ZodValidationPipe(LocalDateSchema)) date: string,
    @Body(new ZodValidationPipe(SetDayStatusRequestSchema))
    body: SetDayStatusRequest,
  ) {
    return this.meals.setDayStatus(user.userId, date, body.incomplete);
  }

  @Post()
  create(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(CreateMealRequestSchema))
    body: CreateMealRequest,
  ) {
    return this.meals.create(user.userId, body);
  }

  @Post('log-again')
  logAgain(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(LogAgainRequestSchema)) body: LogAgainRequest,
  ) {
    return this.meals.logAgain(user.userId, body);
  }

  @Post('parse-text')
  @HttpCode(200)
  parseText(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(ParseMealTextRequestSchema))
    body: ParseMealTextRequest,
  ) {
    return this.meals.parseText(user.userId, body.text);
  }

  @Get('day/:date')
  getDay(
    @CurrentUser() user: AuthRequestUser,
    @Param('date', new ZodValidationPipe(LocalDateSchema)) date: string,
  ) {
    return this.meals.getDay(user.userId, date);
  }

  @Get()
  list(
    @CurrentUser() user: AuthRequestUser,
    @Query(new ZodValidationPipe(MealRangeQuerySchema)) query: MealRangeQuery,
  ) {
    return this.meals.list(user.userId, query);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(UpdateMealRequestSchema))
    body: UpdateMealRequest,
  ) {
    return this.meals.update(user.userId, id, body);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.meals.remove(user.userId, id);
  }
}
