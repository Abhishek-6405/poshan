import { Logger } from '@nestjs/common';
import moduleRuntime from 'node:module';
import { GeminiAiService } from './gemini-ai.service';
import { AiModule } from './ai.module';
import {
  MEAL_PHOTO_PROVIDER,
  type MealPhotoProvider,
} from './meal-photo-provider';
import { OllamaAiService } from './ollama-ai.service';

describe('Optional AI startup', () => {
  const savedEnvironment = { ...process.env };
  let warning: jest.SpiedFunction<Logger['warn']>;
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    delete process.env.POSHAN_AI_TEST_MOCK;
    warning = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    for (const key of [
      'NODE_ENV',
      'POSHAN_AI_TEST_MOCK',
      'OLLAMA_BASE_URL',
      'AI_PROVIDER',
      'GEMINI_API_KEY',
    ]) {
      if (savedEnvironment[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnvironment[key];
    }
    jest.restoreAllMocks();
  });

  it('does not crash application construction for invalid optional Ollama configuration', () => {
    process.env.OLLAMA_BASE_URL = 'not-a-url';
    const provider = new OllamaAiService();
    expect(provider.available).toBe(false);
    expect(warning).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'OLLAMA_BASE_URL' }),
    );
  });

  it('contains an unexpected warm-up rejection without blocking module initialization', async () => {
    process.env.OLLAMA_BASE_URL = 'http://localhost:11434';
    process.env.NODE_ENV = 'development';
    process.env.AI_PROVIDER = 'ollama';
    const provider = new OllamaAiService();
    jest
      .spyOn(provider, 'warmUp')
      .mockRejectedValue(new Error('warm-up unavailable'));
    expect(provider.onModuleInit()).toBeUndefined();
    await Promise.resolve();
    expect(warning).toHaveBeenCalled();
  });

  it('disables Gemini if its optional SDK cannot initialize without logging raw errors', () => {
    process.env.GEMINI_API_KEY = 'unit-test-key';
    jest.spyOn(moduleRuntime, 'createRequire').mockImplementation(() => {
      throw new Error('private provider details');
    });
    expect(new GeminiAiService().available).toBe(false);
    expect(JSON.stringify(warning.mock.calls)).not.toContain(
      'private provider details',
    );
    expect(warning).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'gemini',
        reason: 'initialization_failed',
      }),
    );
  });

  it('registers an unavailable photo provider instead of crashing for an invalid selection', async () => {
    process.env.AI_PROVIDER = 'unregistered-provider';
    const providers = Reflect.getMetadata('providers', AiModule) as {
      provide?: unknown;
      useFactory?: (...providers: MealPhotoProvider[]) => MealPhotoProvider;
    }[];
    const factory = providers.find(
      (provider) => provider.provide === MEAL_PHOTO_PROVIDER,
    )?.useFactory;
    expect(factory).toBeDefined();
    const stub: MealPhotoProvider = {
      available: true,
      identifyPhoto: jest.fn(),
    };
    const provider = factory!(stub, stub, stub);
    expect(provider.available).toBe(false);
    await expect(
      provider.identifyPhoto(Buffer.alloc(0), 'image/jpeg'),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});
