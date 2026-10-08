import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { z } from 'zod';
import {
  LifestyleSettingsSchema,
  PlanRequestSchema,
  PriceRequestSchema,
  StepsRequestSchema,
  type LifestyleSettings,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PlanningService } from './planning.service';
const SlotSchema = z.object({
  day: z.number().int().min(0).max(6),
  slot: z.number().int().min(0).max(3),
});
@Controller('planning')
@UseGuards(JwtAuthGuard)
export class PlanningController {
  constructor(private readonly planning: PlanningService) {}
  @Get('settings') settings(@CurrentUser() user: AuthRequestUser) {
    return this.planning.settings(user.userId);
  }
  @Put('settings') saveSettings(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(LifestyleSettingsSchema))
    body: LifestyleSettings,
  ) {
    return this.planning.saveSettings(user.userId, body);
  }
  @Put('prices') price(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(PriceRequestSchema))
    body: { foodId: string; priceInr: number },
  ) {
    return this.planning.savePrice(user.userId, body.foodId, body.priceInr);
  }
  @Get('plan') current(@CurrentUser() user: AuthRequestUser) {
    return this.planning.current(user.userId);
  }
  @Post('plan') generate(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(PlanRequestSchema)) body: { budgetInr: number },
  ) {
    return this.planning.generate(user.userId, body.budgetInr);
  }
  @Post('plan/:id/alternatives') alternatives(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(SlotSchema))
    body: { day: number; slot: number },
  ) {
    return this.planning.alternatives(user.userId, id, body.day, body.slot);
  }
  @Post('plan/:id/swap') swap(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(
      new ZodValidationPipe(SlotSchema.extend({ mainId: z.string().uuid() })),
    )
    body: { day: number; slot: number; mainId: string },
  ) {
    return this.planning.swap(
      user.userId,
      id,
      body.day,
      body.slot,
      body.mainId,
    );
  }
  @Put('plan/:id/grocery') grocery(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(
      new ZodValidationPipe(
        z.object({
          index: z.number().int().nonnegative(),
          checked: z.boolean(),
        }),
      ),
    )
    body: { index: number; checked: boolean },
  ) {
    return this.planning.grocery(user.userId, id, body.index, body.checked);
  }
  @Post('plan/:id/log') log(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(SlotSchema))
    body: { day: number; slot: number },
  ) {
    return this.planning.logMeal(user.userId, id, body.day, body.slot);
  }
  @Get('insights') insights(@CurrentUser() user: AuthRequestUser) {
    return this.planning.insights(user.userId);
  }
  @Put('steps') steps(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(StepsRequestSchema)) body: { steps: number },
  ) {
    return this.planning.steps(user.userId, body.steps);
  }
  @Post('water') water(@CurrentUser() user: AuthRequestUser) {
    return this.planning.water(user.userId);
  }
}
