import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

export type AuthRequestUser = {
  userId: string;
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthRequestUser => {
    const request = ctx.switchToHttp().getRequest<Request & { user?: AuthRequestUser }>();
    if (!request.user?.userId) {
      throw new UnauthorizedException('Not authenticated');
    }
    return request.user;
  },
);
