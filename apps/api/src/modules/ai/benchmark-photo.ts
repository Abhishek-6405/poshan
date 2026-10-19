import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { config as loadEnv } from 'dotenv';
import { findRepoRootEnvPath } from '../../common/repo-root-env';
import { OllamaAiService } from './ollama-ai.service';

async function benchmark(): Promise<void> {
  loadEnv({ path: findRepoRootEnvPath(__dirname), quiet: true });
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.POSHAN_AI_TEST_MOCK === '1'
  )
    throw new Error('Run live benchmarks separately from tests.');
  const imagePath = process.argv[2];
  if (!imagePath) throw new Error('Provide the path to a meal JPEG.');
  const image = await readFile(imagePath);
  const digest = createHash('sha256').update(image).digest('hex');
  const previousModel = process.env.OLLAMA_MODEL;
  try {
    for (const model of ['qwen3-vl:8b', 'qwen3-vl:4b']) {
      process.env.OLLAMA_MODEL = model;
      const provider = new OllamaAiService();
      if (!(await provider.warmUp()))
        throw new Error(`Could not warm ${model}`);
      const started = performance.now();
      try {
        const result = await provider.identifyPhoto(
          image,
          'image/jpeg',
          'VEGETARIAN',
        );
        console.log(
          JSON.stringify({
            model,
            imageSha256: digest,
            seconds: Math.round((performance.now() - started) / 100) / 10,
            items: result.items,
          }),
        );
      } catch (error) {
        console.log(
          JSON.stringify({
            model,
            imageSha256: digest,
            seconds: Math.round((performance.now() - started) / 100) / 10,
            error: error instanceof Error ? error.message : 'Benchmark failed',
          }),
        );
        process.exitCode = 1;
      }
    }
  } finally {
    image.fill(0);
    if (previousModel === undefined) delete process.env.OLLAMA_MODEL;
    else process.env.OLLAMA_MODEL = previousModel;
  }
}

if (require.main === module) {
  void benchmark().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Benchmark failed');
    process.exitCode = 1;
  });
}
