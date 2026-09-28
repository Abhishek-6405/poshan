import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CreateWeightRequestSchema,
  WeightRangeQuerySchema,
  type CreateWeightRequest,
  type WeightRangeQuery,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WeightService } from './weight.service';

@Controller('weight')
@UseGuards(JwtAuthGuard)
export class WeightController {
  constructor(private readonly weight: WeightService) {}

  @Post()
  create(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(CreateWeightRequestSchema))
    body: CreateWeightRequest,
  ) {
    return this.weight.create(user.userId, body);
  }

  @Get()
  list(
    @CurrentUser() user: AuthRequestUser,
    @Query(new ZodValidationPipe(WeightRangeQuerySchema))
    query: WeightRangeQuery,
  ) {
    return this.weight.list(user.userId, query);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.weight.remove(user.userId, id);
  }
}
