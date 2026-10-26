import { Logger, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MEAL_TEXT_PARSER } from '../meals/parser/meal-text-parser.interface';
import { RuleBasedMealTextParser } from '../meals/parser/rule-based-meal-text.parser';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FoodsModule } from '../foods/foods.module';
import { AiController } from './ai.controller';
import { AiMealTextParser } from './ai-meal-text.parser';
import { AiService } from './ai.service';
import { AnthropicAiService, AiProviderFailure } from './anthropic-ai.service';
import { OllamaAiService } from './ollama-ai.service';
import { GeminiAiService } from './gemini-ai.service';
import { PhotoScanJobsService } from './photo-scan-jobs.service';
import {
  MEAL_PHOTO_PROVIDER,
  selectPhotoProvider,
  type MealPhotoProvider,
} from './meal-photo-provider';

@Module({
  imports: [JwtModule.register({}), FoodsModule],
  controllers: [AiController],
  providers: [
    JwtAuthGuard,
    AiService,
    PhotoScanJobsService,
    AnthropicAiService,
    OllamaAiService,
    GeminiAiService,
    {
      provide: MEAL_PHOTO_PROVIDER,
      inject: [AnthropicAiService, OllamaAiService, GeminiAiService],
      useFactory: (
        anthropic: AnthropicAiService,
        ollama: OllamaAiService,
        gemini: GeminiAiService,
      ): MealPhotoProvider => {
        try {
          return selectPhotoProvider<MealPhotoProvider>(
            process.env.AI_PROVIDER,
            anthropic,
            ollama,
            gemini,
          );
        } catch {
          new Logger('AiModule').warn({
            event: 'optional_ai_unavailable',
            key: 'AI_PROVIDER',
            reason: 'invalid_configuration',
          });
          return {
            available: false,
            identifyPhoto: () =>
              Promise.reject(new AiProviderFailure('UNAVAILABLE')),
          };
        }
      },
    },
    RuleBasedMealTextParser,
    AiMealTextParser,
    { provide: MEAL_TEXT_PARSER, useExisting: AiMealTextParser },
  ],
  exports: [MEAL_TEXT_PARSER],
})
export class AiModule {}
