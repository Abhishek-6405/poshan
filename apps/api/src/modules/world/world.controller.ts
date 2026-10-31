import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  BuyItemSchema,
  EquipItemSchema,
  GameAnswerSchema,
  StartGameSchema,
  WaterLogSchema,
  type GameAnswer,
  type GameKind,
  type ThaliTheme,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WorldService } from './world.service';
import { KhelService } from './khel.service';
import { BuddyRoomService } from './buddy-room.service';

@Controller('world')
@UseGuards(JwtAuthGuard)
export class WorldController {
  constructor(
    private readonly world: WorldService,
    private readonly khel: KhelService,
    private readonly room: BuddyRoomService,
  ) {}
  @Get() state(@CurrentUser() user: AuthRequestUser) {
    return this.world.state(user.userId);
  }
  @Get('room') roomContext(@CurrentUser() user: AuthRequestUser) {
    return this.room.context(user.userId);
  }
  @Post('shop/buy') buy(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(BuyItemSchema)) body: { itemId: string },
  ) {
    return this.world.buy(user.userId, body.itemId);
  }
  @Patch('shop/equip') equip(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(EquipItemSchema))
    body: { itemId: string; equipped: boolean },
  ) {
    return this.world.equip(user.userId, body.itemId, body.equipped);
  }
  @Post('adventure') adventure(@CurrentUser() user: AuthRequestUser) {
    return this.world.startAdventure(user.userId);
  }
  @Post('adventure/:id/collect') collect(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.world.collectAdventure(user.userId, id);
  }
  @Post('water') water(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(WaterLogSchema)) body: { amountMl: number },
  ) {
    return this.world.water(user.userId, body.amountMl);
  }
  @Post('games') @Throttle({ default: { limit: 120, ttl: 60000 } }) startGame(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(StartGameSchema))
    body: { kind: GameKind; theme?: ThaliTheme },
  ) {
    return this.khel.start(user.userId, body.kind, body.theme);
  }
  @Get('games/bests') bestScores(@CurrentUser() user: AuthRequestUser) {
    return this.khel.bestScores(user.userId);
  }
  @Get('games/:id') game(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.khel.get(user.userId, id);
  }
  @Post('games/:id/answer')
  @Throttle({ default: { limit: 120, ttl: 60000 } })
  answer(
    @CurrentUser() user: AuthRequestUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(GameAnswerSchema)) body: GameAnswer,
  ) {
    return this.khel.answer(user.userId, id, body);
  }
}
