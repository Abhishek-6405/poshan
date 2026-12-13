import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  InternalServerErrorException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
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
import type { Request, Response } from 'express';
import { parseMealWriteHeaders, type MealWriteInput } from './meal-write-request';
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
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.write(user.userId, { operation: 'CREATE', body }, request, response);
  }

  @Post('log-again')
  logAgain(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(LogAgainRequestSchema)) body: LogAgainRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.write(user.userId, { operation: 'LOG_AGAIN', body }, request, response);
  }

  private async write(userId: string, input: MealWriteInput, request: Request, response: Response) {
    const headers = parseMealWriteHeaders(request.rawHeaders, input.body.loggedAt);
    if (!headers) {
      return input.operation === 'CREATE'
        ? this.meals.create(userId, input.body)
        : this.meals.logAgain(userId, input.body);
    }
    try {
      const result = await this.meals.writeKeyed(userId, input, headers);
      response.setHeader('Idempotency-Status', result.status);
      return result.body;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // The default exception logger can print ORM invocation arguments.
      throw new InternalServerErrorException('Meal write could not be confirmed. Try the same request again.');
    }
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
