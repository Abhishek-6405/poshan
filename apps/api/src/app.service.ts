import { Injectable } from '@nestjs/common';
import { APP_NAME } from '@poshan/shared';

@Injectable()
export class AppService {
  getHello(): string {
    return `${APP_NAME} API is running. Try GET /health`;
  }
}
