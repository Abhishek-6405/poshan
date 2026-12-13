import { config as loadEnv } from 'dotenv';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { findRepoRootEnvPath } from './common/repo-root-env';

// Load repo-root .env for local development (does not create or modify the file).
loadEnv({ path: findRepoRootEnvPath(__dirname) });

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());

  app.enableCors({
    origin: process.env.APP_URL ?? 'http://localhost:5173',
    credentials: true,
    exposedHeaders: ['Idempotency-Status'],
  });

  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 3000);
  await app.listen(port);

  console.log(`Poshan API listening on http://localhost:${port}`);
}
bootstrap();
