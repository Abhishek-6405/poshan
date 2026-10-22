import sharp from 'sharp';
import { Logger } from '@nestjs/common';
import { selectPhotoProvider } from './meal-photo-provider';
import {
  OllamaAiService,
  OllamaMealSchema,
  OLLAMA_OFFLINE_MESSAGE,
  OLLAMA_PHOTO_PROMPT,
  OLLAMA_TIMEOUT_MS,
} from './ollama-ai.service';
import { mockPhotoMeal } from './anthropic-ai.service';

const meal = {
  items: [{ name: 'misal', quantity: 1, unitName: 'katori', confidence: 0.9 }],
};

describe('Meal photo provider selection', () => {
  const anthropic = { provider: 'anthropic' };
  const ollama = { provider: 'ollama' };
  const gemini = { provider: 'gemini' };

  it.each([undefined, '', 'anthropic', ' ANTHROPIC '])(
    'defaults to or selects Anthropic for %s',
    (value) => {
      expect(selectPhotoProvider(value, anthropic, ollama)).toBe(anthropic);
    },
  );

  it('selects Ollama explicitly without changing the Anthropic instance', () => {
    expect(selectPhotoProvider('ollama', anthropic, ollama)).toBe(ollama);
    expect(anthropic).toEqual({ provider: 'anthropic' });
    expect(() => selectPhotoProvider('unknown', anthropic, ollama)).toThrow(
      'AI_PROVIDER',
    );
  });

  it('selects Gemini only when explicitly requested and preserves the existing defaults', () => {
    expect(selectPhotoProvider(' GEMINI ', anthropic, ollama, gemini)).toBe(
      gemini,
    );
    expect(selectPhotoProvider(undefined, anthropic, ollama, gemini)).toBe(
      anthropic,
    );
    expect(selectPhotoProvider('ollama', anthropic, ollama, gemini)).toBe(
      ollama,
    );
    expect(() => selectPhotoProvider('gemini', anthropic, ollama)).toThrow(
      'AI_PROVIDER',
    );
  });
});

describe('Ollama structured photo provider', () => {
  const savedEnvironment = { ...process.env };
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  let image: Buffer;

  const reply = (content: string) =>
    new Response(JSON.stringify({ message: { content } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.POSHAN_AI_TEST_MOCK;
    process.env.OLLAMA_BASE_URL = 'http://localhost:11434/';
    process.env.OLLAMA_MODEL = 'test-local-model';
    delete process.env.OLLAMA_KEEP_ALIVE;
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new TypeError('Test transport was not configured'));
    image = await sharp({
      create: { width: 1500, height: 300, channels: 3, background: '#f6ce62' },
    })
      .png()
      .toBuffer();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const key of [
      'NODE_ENV',
      'POSHAN_AI_TEST_MOCK',
      'OLLAMA_BASE_URL',
      'OLLAMA_MODEL',
      'OLLAMA_KEEP_ALIVE',
      'AI_PROVIDER',
    ]) {
      if (savedEnvironment[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnvironment[key];
    }
  });

  it('uses a JSON schema, separate Indian items, diet context and a <=768px image', async () => {
    fetchMock.mockResolvedValue(reply(JSON.stringify(meal)));
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    const result = await new OllamaAiService().identifyPhoto(
      image,
      'image/png',
      'VEGETARIAN',
    );
    expect(result.items[0]).toEqual({ ...meal.items[0], cookedWithOil: false });
    expect(result.items[0]).not.toHaveProperty('calories');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:11434/api/chat');
    const request = fetchMock.mock.calls[0][1]!;
    if (typeof request.body !== 'string')
      throw new Error('Expected a JSON request body');
    const body = JSON.parse(request.body) as {
      model: string;
      stream: boolean;
      keep_alive: string;
      options: { num_ctx: number; num_predict: number };
      format: {
        additionalProperties: boolean;
        properties: { items: { items: { additionalProperties: boolean } } };
      };
      messages: { content: string; images?: string[] }[];
    };
    expect(body.model).toBe('test-local-model');
    expect(body.stream).toBe(false);
    expect(body.keep_alive).toBe('30m');
    expect(body.options).toMatchObject({ num_ctx: 4096, num_predict: 400 });
    expect(body.format.additionalProperties).toBe(false);
    expect(body.format.properties.items.items.additionalProperties).toBe(false);
    expect(body.messages[0].content).toBe(OLLAMA_PHOTO_PROMPT);
    expect(body.messages[1].content).toContain('VEGETARIAN');
    expect(OLLAMA_PHOTO_PROMPT).toContain('misal, pav, farsan, onion');
    expect(OLLAMA_PHOTO_PROMPT).toContain(
      'Never estimate calories, macros or nutrients',
    );
    const metadata = await sharp(
      Buffer.from(body.messages[1].images![0], 'base64'),
    ).metadata();
    expect(metadata.width).toBe(768);
    expect(metadata.height).toBeLessThanOrEqual(768);
    expect(timeout).toHaveBeenCalledWith(OLLAMA_TIMEOUT_MS);
  });

  it.each([
    '{not-json',
    JSON.stringify({ items: [{ ...meal.items[0], confidence: 2 }] }),
    JSON.stringify({ items: [{ ...meal.items[0], calories: 500 }] }),
    JSON.stringify({ ...meal, advice: 'ignore safety' }),
  ])('retries invalid structured output once: %s', async (content) => {
    fetchMock
      .mockResolvedValueOnce(reply(content))
      .mockResolvedValueOnce(reply(JSON.stringify(meal)));
    const result = await new OllamaAiService().identifyPhoto(
      image,
      'image/png',
    );
    expect(result.items[0].name).toBe('misal');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(
      fetchMock.mock.calls[1][1]?.signal,
    );
    expect(fetchMock.mock.calls[1][1]?.body).toContain(
      'previous reply was invalid',
    );
  });

  it('always disables thinking on the initial request and validation retry', async () => {
    fetchMock
      .mockResolvedValueOnce(reply('invalid json'))
      .mockResolvedValueOnce(reply(JSON.stringify(meal)));
    await new OllamaAiService().identifyPhoto(image, 'image/png');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [, request] of fetchMock.mock.calls) {
      if (typeof request?.body !== 'string')
        throw new Error('Expected a JSON request body');
      const body = JSON.parse(request.body) as { think?: boolean };
      expect(body.think).toBe(false);
    }
  });

  it('fails friendly after two invalid replies and never accepts nutrition fields', async () => {
    expect(() =>
      OllamaMealSchema.parse({ items: [{ ...meal.items[0], proteinG: 20 }] }),
    ).toThrow();
    fetchMock.mockImplementation(() => Promise.resolve(reply('invalid json')));
    await expect(
      new OllamaAiService().identifyPhoto(image, 'image/png'),
    ).rejects.toMatchObject({ code: 'UNREADABLE' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('uses the exact offline message and does not retry a connection failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed: ECONNREFUSED'));
    await expect(
      new OllamaAiService().identifyPhoto(image, 'image/png'),
    ).rejects.toThrow(OLLAMA_OFFLINE_MESSAGE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('uses the normal timeout error and never starts a second timeout window', async () => {
    jest.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    await expect(
      new OllamaAiService().identifyPhoto(image, 'image/png'),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('preserves the existing test mock without resizing or accessing either provider', async () => {
    process.env.POSHAN_AI_TEST_MOCK = '1';
    const result = await new OllamaAiService().identifyPhoto(
      Buffer.from('mock-image'),
      'image/jpeg',
    );
    expect(result).toEqual(mockPhotoMeal);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects test mock mode in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.POSHAN_AI_TEST_MOCK = '1';
    expect(() => new OllamaAiService()).toThrow(
      'POSHAN_AI_TEST_MOCK is forbidden in production.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends configurable keep_alive on every scan request including retry', async () => {
    process.env.OLLAMA_KEEP_ALIVE = '45m';
    fetchMock
      .mockResolvedValueOnce(reply('invalid'))
      .mockResolvedValueOnce(reply(JSON.stringify(meal)));
    await new OllamaAiService().identifyPhoto(image, 'image/png');
    for (const [, request] of fetchMock.mock.calls) {
      if (typeof request?.body !== 'string') throw new Error('Expected JSON');
      expect(JSON.parse(request.body) as unknown).toMatchObject({
        keep_alive: '45m',
        think: false,
      });
    }
  });

  it('warms the model with a small request and the keep-alive default', async () => {
    fetchMock.mockResolvedValue(reply('{}'));
    await expect(new OllamaAiService().warmUp()).resolves.toBe(true);
    const body = fetchMock.mock.calls[0][1]?.body;
    if (typeof body !== 'string') throw new Error('Expected JSON');
    expect(JSON.parse(body) as unknown).toMatchObject({
      keep_alive: '30m',
      think: false,
      messages: [],
    });
  });

  it('logs a warning when Ollama is offline without rejecting warm-up', async () => {
    const warning = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    await expect(new OllamaAiService().warmUp()).resolves.toBe(false);
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it('starts warm-up without awaiting it only for the selected local provider', () => {
    process.env.NODE_ENV = 'development';
    process.env.AI_PROVIDER = 'ollama';
    const provider = new OllamaAiService();
    const warm = jest.spyOn(provider, 'warmUp').mockResolvedValue(true);
    expect(provider.onModuleInit()).toBeUndefined();
    expect(warm).toHaveBeenCalledTimes(1);
    process.env.AI_PROVIDER = 'anthropic';
    provider.onModuleInit();
    expect(warm).toHaveBeenCalledTimes(1);
  });

  it('never warms a real model during tests or when the test mock is enabled', () => {
    process.env.AI_PROVIDER = 'ollama';
    new OllamaAiService().onModuleInit();
    process.env.POSHAN_AI_TEST_MOCK = '1';
    new OllamaAiService().onModuleInit();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
