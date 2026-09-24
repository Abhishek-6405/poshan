import { Controller, Get } from '@nestjs/common';
import { APP_NAME, type HealthResponse } from '@poshan/shared';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /** Root ping — kept for Nest default scaffolding compatibility. */
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /** Health check used by web/api-client during setup and devops. */
  @Get('health')
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      version: '0.0.1',
      app: APP_NAME,
    };
  }
}
