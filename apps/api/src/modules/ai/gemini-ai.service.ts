import type {
  GoogleGenAI as GoogleGenAIClient,
  GoogleGenAIOptions,
} from '@google/genai' with { 'resolution-mode': 'import' };
import { createRequire } from 'node:module';
import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { z } from 'zod/v4';
import {
  IdentifiedMealSchema,
  type DietType,
  type IdentifiedMeal,
} from '@poshan/shared';
import {
  AiProviderFailure,
  mockPhotoMeal,
  type AiProviderFailureCode,
} from './anthropic-ai.service';
import { OLLAMA_PHOTO_PROMPT, OllamaMealSchema } from './ollama-ai.service';
import type { MealPhotoProvider } from './meal-photo-provider';

export const GEMINI_MODEL_DEFAULT = 'gemini-3.5-flash-lite';
export const GEMINI_TIMEOUT_MS = 180_000;
export const GeminiMealSchema = OllamaMealSchema;
export type GeminiFailureReason =
  | 'invalid_key'
  | 'quota_or_rate_limit'
  | 'model_not_found'
  | 'network'
  | 'timeout'
  | 'permission_denied'
  | 'invalid_structured_output'
  | 'not_configured'
  | 'provider_unavailable';

export function geminiFailureDiagnostic(
  error: unknown,
  aborted = false,
): { status: number | null; reason: GeminiFailureReason } {
  const details = error as {
    status?: unknown;
    code?: unknown;
    name?: unknown;
    message?: unknown;
    cause?: { code?: unknown; message?: unknown };
  } | null;
  const status =
    typeof details?.status === 'number'
      ? details.status
      : typeof details?.code === 'number'
        ? details.code
        : null;
  const text = [
    details?.name,
    details?.message,
    details?.code,
    details?.cause?.code,
    details?.cause?.message,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');
  const reason: GeminiFailureReason =
    aborted ||
    status === 408 ||
    status === 504 ||
    /timeout|timed out|AbortError/i.test(text)
      ? 'timeout'
      : status === 401 ||
          /API_KEY_INVALID|API key not valid|invalid.{0,20}api.?key|api.?key.{0,20}(invalid|expired|revoked)/i.test(
            text,
          )
        ? 'invalid_key'
        : status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(text)
          ? 'quota_or_rate_limit'
          : status === 404 ||
              /NOT_FOUND|model.{0,80}(not found|not supported|not exist)/i.test(
                text,
              )
            ? 'model_not_found'
            : status === 403
              ? 'permission_denied'
              : /fetch failed|network|ECONN|ENOTFOUND|connection|EAI_AGAIN/i.test(
                    text,
                  )
                ? 'network'
                : error instanceof SyntaxError || error instanceof z.ZodError
                  ? 'invalid_structured_output'
                  : 'provider_unavailable';
  return { status, reason };
}

function friendlyFailure(reason: GeminiFailureReason): AiProviderFailure {
  const codes: Record<GeminiFailureReason, AiProviderFailureCode> = {
    invalid_key: 'AUTH',
    not_configured: 'AUTH',
    permission_denied: 'AUTH',
    quota_or_rate_limit: 'RATE_LIMIT',
    model_not_found: 'UNAVAILABLE',
    network: 'UNAVAILABLE',
    timeout: 'TIMEOUT',
    invalid_structured_output: 'UNREADABLE',
    provider_unavailable: 'UNAVAILABLE',
  };
  return new AiProviderFailure(codes[reason]);
}

@Injectable()
export class GeminiAiService implements MealPhotoProvider {
  private readonly logger = new Logger(GeminiAiService.name);
  private readonly client: GoogleGenAIClient | null;
  private readonly model =
    process.env.GEMINI_MODEL?.trim() || GEMINI_MODEL_DEFAULT;
  private readonly testMockEnabled: boolean;

  constructor() {
    const mockRequested = process.env.POSHAN_AI_TEST_MOCK === '1';
    if (mockRequested && process.env.NODE_ENV !== 'test') {
      throw new Error(
        process.env.NODE_ENV === 'production'
          ? 'POSHAN_AI_TEST_MOCK is forbidden in production.'
          : 'POSHAN_AI_TEST_MOCK is only available when NODE_ENV=test.',
      );
    }
    this.testMockEnabled = mockRequested;
    const key = process.env.GEMINI_API_KEY?.trim();
    this.client = null;
    if (key && !mockRequested) {
      try {
        const { GoogleGenAI } = createRequire(__filename)('@google/genai') as {
          GoogleGenAI: new (options: GoogleGenAIOptions) => GoogleGenAIClient;
        };
        this.client = new GoogleGenAI({
          apiKey: key,
          httpOptions: {
            timeout: GEMINI_TIMEOUT_MS,
            retryOptions: { attempts: 1 },
          },
        });
      } catch {
        this.logger.warn({
          event: 'optional_ai_unavailable',
          provider: 'gemini',
          key: 'GEMINI_API_KEY',
          reason: 'initialization_failed',
        });
      }
    }
  }

  get available(): boolean {
    return this.testMockEnabled || this.client !== null;
  }

  async identifyPhoto(
    image: Buffer,
    _mediaType: 'image/jpeg' | 'image/png',
    dietType?: DietType | null,
    jobSignal?: AbortSignal,
  ): Promise<IdentifiedMeal> {
    if (this.testMockEnabled) return IdentifiedMealSchema.parse(mockPhotoMeal);
    if (!this.client) {
      this.logger.warn({
        event: 'photo_provider_failure',
        provider: 'gemini',
        model: this.model,
        status: null,
        reason: 'not_configured',
      });
      throw friendlyFailure('not_configured');
    }
    const deadline = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
    const signal = jobSignal
      ? AbortSignal.any([deadline, jobSignal])
      : deadline;
    let resized: Buffer;
    try {
      signal.throwIfAborted();
      resized = await sharp(image, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize({
          width: 768,
          height: 768,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality: 80 })
        .toBuffer();
    } catch {
      throw new AiProviderFailure(signal.aborted ? 'TIMEOUT' : 'UNREADABLE');
    }
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        let text: string | undefined;
        try {
          signal.throwIfAborted();
          const response = await this.client.models.generateContent({
            model: this.model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    inlineData: {
                      mimeType: 'image/jpeg',
                      data: resized.toString('base64'),
                    },
                  },
                  {
                    text: `Diet type: ${dietType ?? 'not specified'}. Identify each visible item separately.${attempt ? ' The previous response was invalid. Return only JSON matching the schema, without nutrition or extra fields.' : ''}`,
                  },
                ],
              },
            ],
            config: {
              systemInstruction: OLLAMA_PHOTO_PROMPT,
              responseMimeType: 'application/json',
              responseJsonSchema: z.toJSONSchema(GeminiMealSchema),
              maxOutputTokens: 1200,
              automaticContinuation: false,
              abortSignal: signal,
            },
          });
          text = response.text;
        } catch (error) {
          const diagnostic = geminiFailureDiagnostic(error, signal.aborted);
          this.logger.warn({
            event: 'photo_provider_failure',
            provider: 'gemini',
            model: this.model,
            ...diagnostic,
          });
          throw friendlyFailure(diagnostic.reason);
        }
        try {
          signal.throwIfAborted();
          const identified = GeminiMealSchema.parse(JSON.parse(text ?? ''));
          return IdentifiedMealSchema.parse({
            items: identified.items.map((item) => ({
              ...item,
              cookedWithOil: false,
            })),
          });
        } catch {
          if (signal.aborted) throw friendlyFailure('timeout');
          this.logger.warn({
            event: 'photo_provider_invalid_output',
            provider: 'gemini',
            model: this.model,
            reason: 'invalid_structured_output',
            attempt: attempt + 1,
          });
          if (attempt === 1) throw friendlyFailure('invalid_structured_output');
        }
      }
      throw friendlyFailure('invalid_structured_output');
    } finally {
      resized.fill(0);
    }
  }
}
