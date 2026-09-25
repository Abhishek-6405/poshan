import {
  BadRequestException,
  PipeTransform,
  Injectable,
} from '@nestjs/common';
import type { ZodTypeAny } from 'zod';

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodTypeAny) {}

  transform(value: unknown): unknown {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const message = result.error.issues
        .map((issue: { message: string }) => issue.message)
        .join('; ');
      throw new BadRequestException(message || 'Invalid request');
    }
    return result.data;
  }
}
