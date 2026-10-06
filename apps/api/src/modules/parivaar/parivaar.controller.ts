import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  CreateParivaarSchema,
  JoinParivaarSchema,
  SendParivaarCheerSchema,
  VoteParivaarQuestSchema,
  type ParivaarCheerKind,
} from '@poshan/shared';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  CurrentUser,
  type AuthRequestUser,
} from '../auth/decorators/current-user.decorator';
import { ParivaarService } from './parivaar.service';

@Controller('parivaar')
@UseGuards(JwtAuthGuard)
export class ParivaarController {
  constructor(private readonly parivaar: ParivaarService) {}

  @Get('high-scores')
  highScores(@CurrentUser() user: AuthRequestUser) {
    return this.parivaar.familyHighScores(user.userId);
  }

  @Get()
  list(@CurrentUser() user: AuthRequestUser) {
    return this.parivaar.list(user.userId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(CreateParivaarSchema)) body: { name: string },
  ) {
    return this.parivaar.create(user.userId, body);
  }

  @Post('join')
  join(
    @CurrentUser() user: AuthRequestUser,
    @Body(new ZodValidationPipe(JoinParivaarSchema)) body: { code: string },
  ) {
    return this.parivaar.join(user.userId, body);
  }

  @Get(':parivaarId')
  group(
    @CurrentUser() user: AuthRequestUser,
    @Param('parivaarId', new ParseUUIDPipe()) parivaarId: string,
  ) {
    return this.parivaar.getGroup(user.userId, parivaarId);
  }

  @Post(':parivaarId/leave')
  leave(
    @CurrentUser() user: AuthRequestUser,
    @Param('parivaarId', new ParseUUIDPipe()) parivaarId: string,
  ) {
    return this.parivaar.leave(user.userId, parivaarId);
  }

  @Delete(':parivaarId/members/:memberUserId')
  removeMember(
    @CurrentUser() user: AuthRequestUser,
    @Param('parivaarId', new ParseUUIDPipe()) parivaarId: string,
    @Param('memberUserId', new ParseUUIDPipe()) memberUserId: string,
  ) {
    return this.parivaar.removeMember(user.userId, parivaarId, memberUserId);
  }

  @Post(':parivaarId/cheers')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  sendCheer(
    @CurrentUser() user: AuthRequestUser,
    @Param('parivaarId', new ParseUUIDPipe()) parivaarId: string,
    @Body(new ZodValidationPipe(SendParivaarCheerSchema))
    body: { toUserId: string; kind: ParivaarCheerKind },
  ) {
    return this.parivaar.sendCheer(user.userId, parivaarId, body);
  }

  @Post(':parivaarId/votes')
  vote(
    @CurrentUser() user: AuthRequestUser,
    @Param('parivaarId', new ParseUUIDPipe()) parivaarId: string,
    @Body(new ZodValidationPipe(VoteParivaarQuestSchema))
    body: { questCode: string },
  ) {
    return this.parivaar.vote(user.userId, parivaarId, body);
  }
}
