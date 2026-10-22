import type { GoogleGenAI as GoogleGenAIClient } from '@google/genai' with {
  'resolution-mode': 'import',
};
import { Logger } from '@nestjs/common';
import sharp from 'sharp';
import {
  GeminiAiService,
  GeminiMealSchema,
  GEMINI_MODEL_DEFAULT,
  GEMINI_TIMEOUT_MS,
  geminiFailureDiagnostic,
} from './gemini-ai.service';
import { mockPhotoMeal } from './anthropic-ai.service';
import { OLLAMA_PHOTO_PROMPT } from './ollama-ai.service';
import { selectPhotoProvider } from './meal-photo-provider';

type Generated = Awaited<
  ReturnType<GoogleGenAIClient['models']['generateContent']>
>;
const meal = {
  items: [
    { name: 'dal tadka', quantity: 1, unitName: 'katori', confidence: 0.95 },
  ],
};
const response = (text: string) => ({ text }) as Generated;

describe('Gemini meal photo provider', () => {
  const saved = { ...process.env };
  let generate: jest.MockedFunction<
    GoogleGenAIClient['models']['generateContent']
  >;
  let warning: jest.SpiedFunction<Logger['warn']>;
  let image: Buffer;

  function createProvider(): GeminiAiService {
    const provider = new GeminiAiService();
    const client = Reflect.get(provider, 'client') as GoogleGenAIClient | null;
    if (client)
      jest.spyOn(client.models, 'generateContent').mockImplementation(generate);
    return provider;
  }

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.POSHAN_AI_TEST_MOCK;
    process.env.GEMINI_API_KEY = 'unit-test-secret';
    delete process.env.GEMINI_MODEL;
    generate = jest
      .fn()
      .mockRejectedValue(new Error('No test response configured'));
    warning = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    image = await sharp({
      create: { width: 1500, height: 900, channels: 3, background: '#f6ce62' },
    })
      .png()
      .toBuffer();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of [
      'NODE_ENV',
      'POSHAN_AI_TEST_MOCK',
      'GEMINI_API_KEY',
      'GEMINI_MODEL',
    ]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('selects Gemini explicitly while preserving Anthropic and Ollama selection', () => {
    const anthropic = { available: true };
    const ollama = { available: true };
    const gemini = createProvider();
    expect(selectPhotoProvider('gemini', anthropic, ollama, gemini)).toBe(
      gemini,
    );
    expect(selectPhotoProvider(undefined, anthropic, ollama, gemini)).toBe(
      anthropic,
    );
    expect(selectPhotoProvider('ollama', anthropic, ollama, gemini)).toBe(
      ollama,
    );
    expect(generate).not.toHaveBeenCalled();
  });

  it('sends the resized image, existing Indian-food prompt, diet context and strict JSON schema', async () => {
    generate.mockResolvedValue(response(JSON.stringify(meal)));
    const deadline = jest.spyOn(AbortSignal, 'timeout');
    const result = await createProvider().identifyPhoto(
      image,
      'image/png',
      'JAIN',
    );
    expect(result).toEqual({
      items: [{ ...meal.items[0], cookedWithOil: false }],
    });
    const request = generate.mock.calls[0][0];
    expect(request).toMatchObject({
      model: GEMINI_MODEL_DEFAULT,
      config: {
        systemInstruction: OLLAMA_PHOTO_PROMPT,
        responseMimeType: 'application/json',
        automaticContinuation: false,
      },
    });
    const contents = request.contents as {
      parts: {
        inlineData?: { data: string; mimeType: string };
        text?: string;
      }[];
    }[];
    expect(contents[0].parts[1].text).toContain('JAIN');
    const inline = contents[0].parts[0].inlineData!;
    expect(inline.mimeType).toBe('image/jpeg');
    const metadata = await sharp(Buffer.from(inline.data, 'base64')).metadata();
    expect(metadata.width).toBe(768);
    expect(metadata.height).toBeLessThanOrEqual(768);
    const schema = request.config?.responseJsonSchema as {
      additionalProperties: boolean;
      properties: {
        items: {
          items: {
            properties: Record<string, unknown>;
            additionalProperties: boolean;
          };
        };
      };
    };
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.items.items.additionalProperties).toBe(false);
    expect(Object.keys(schema.properties.items.items.properties)).toEqual([
      'name',
      'quantity',
      'unitName',
      'confidence',
    ]);
    expect(result.items[0]).not.toHaveProperty('calories');
    expect(deadline).toHaveBeenCalledWith(GEMINI_TIMEOUT_MS);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('honors the configured Gemini model', async () => {
    process.env.GEMINI_MODEL = 'configured-test-model';
    generate.mockResolvedValue(response(JSON.stringify(meal)));
    await createProvider().identifyPhoto(image, 'image/png');
    expect(generate.mock.calls[0][0].model).toBe('configured-test-model');
  });

  it.each([
    'invalid json',
    JSON.stringify({ items: [{ ...meal.items[0], quantity: 'one' }] }),
    JSON.stringify({ items: [{ ...meal.items[0], confidence: 1.5 }] }),
    JSON.stringify({ items: [{ ...meal.items[0], calories: 300 }] }),
    JSON.stringify({ items: [{ ...meal.items[0], proteinG: 20 }] }),
    JSON.stringify({ ...meal, advice: 'extra field' }),
  ])('retries invalid structured output once: %s', async (text) => {
    generate
      .mockResolvedValueOnce(response(text))
      .mockResolvedValueOnce(response(JSON.stringify(meal)));
    await expect(
      createProvider().identifyPhoto(image, 'image/png'),
    ).resolves.toHaveProperty('items');
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[0][0].config?.abortSignal).toBe(
      generate.mock.calls[1][0].config?.abortSignal,
    );
    expect(JSON.stringify(generate.mock.calls[1][0].contents)).toContain(
      'previous response was invalid',
    );
  });

  it('returns the existing friendly unreadable-photo error after two invalid replies', async () => {
    generate.mockResolvedValue(response('not json'));
    await expect(
      createProvider().identifyPhoto(image, 'image/png'),
    ).rejects.toMatchObject({ code: 'UNREADABLE' });
    expect(generate).toHaveBeenCalledTimes(2);
    expect(() =>
      GeminiMealSchema.parse({ items: [{ ...meal.items[0], fatG: 10 }] }),
    ).toThrow();
  });

  it.each([
    [
      { status: 400, message: 'API_KEY_INVALID: unit-test-secret' },
      'invalid_key',
      'AUTH',
    ],
    [{ status: 401 }, 'invalid_key', 'AUTH'],
    [
      { status: 429, message: 'RESOURCE_EXHAUSTED unit-test-secret' },
      'quota_or_rate_limit',
      'RATE_LIMIT',
    ],
    [
      { status: 404, message: 'model not found unit-test-secret' },
      'model_not_found',
      'UNAVAILABLE',
    ],
    [new TypeError('fetch failed unit-test-secret'), 'network', 'UNAVAILABLE'],
    [{ name: 'TimeoutError' }, 'timeout', 'TIMEOUT'],
    [{ status: 403 }, 'permission_denied', 'AUTH'],
    [{ status: 500 }, 'provider_unavailable', 'UNAVAILABLE'],
  ] as const)(
    'maps errors without leaking provider details: %s',
    async (error, reason, code) => {
      generate.mockRejectedValue(error);
      await expect(
        createProvider().identifyPhoto(image, 'image/png'),
      ).rejects.toMatchObject({ code });
      expect(generate).toHaveBeenCalledTimes(1);
      expect(warning).toHaveBeenCalledWith(
        expect.objectContaining({ provider: 'gemini', reason }),
      );
      expect(JSON.stringify(warning.mock.calls)).not.toContain(
        'unit-test-secret',
      );
      expect(JSON.stringify(geminiFailureDiagnostic(error))).not.toContain(
        'unit-test-secret',
      );
    },
  );

  it('reports unavailable without a key and never calls the model', async () => {
    delete process.env.GEMINI_API_KEY;
    const provider = createProvider();
    expect(provider.available).toBe(false);
    await expect(
      provider.identifyPhoto(image, 'image/png'),
    ).rejects.toMatchObject({ code: 'AUTH' });
    expect(generate).not.toHaveBeenCalled();
  });

  it('does not send a cancelled scan or invalid image to the model', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      createProvider().identifyPhoto(
        image,
        'image/png',
        null,
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
    await expect(
      createProvider().identifyPhoto(Buffer.from('invalid photo'), 'image/png'),
    ).rejects.toMatchObject({ code: 'UNREADABLE' });
    expect(generate).not.toHaveBeenCalled();
  });

  it('preserves the existing test mock without SDK generation or image processing', async () => {
    process.env.POSHAN_AI_TEST_MOCK = '1';
    delete process.env.GEMINI_API_KEY;
    const provider = createProvider();
    expect(provider.available).toBe(true);
    await expect(
      provider.identifyPhoto(Buffer.from('mock-image'), 'image/jpeg'),
    ).resolves.toEqual(mockPhotoMeal);
    expect(generate).not.toHaveBeenCalled();
  });

  it('rejects test mock mode outside tests', () => {
    process.env.POSHAN_AI_TEST_MOCK = '1';
    process.env.NODE_ENV = 'production';
    expect(() => new GeminiAiService()).toThrow(
      'POSHAN_AI_TEST_MOCK is forbidden in production.',
    );
    expect(generate).not.toHaveBeenCalled();
  });
});
