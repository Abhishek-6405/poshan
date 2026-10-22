import type { DietType, IdentifiedMeal } from '@poshan/shared';

export const MEAL_PHOTO_PROVIDER = Symbol('MEAL_PHOTO_PROVIDER');

export interface MealPhotoProvider {
  readonly available: boolean;
  identifyPhoto(
    image: Buffer,
    mediaType: 'image/jpeg' | 'image/png',
    dietType?: DietType | null,
    signal?: AbortSignal,
  ): Promise<IdentifiedMeal>;
}

export function selectPhotoProvider<T>(
  provider: string | undefined,
  anthropic: T,
  ollama: T,
  gemini?: T,
): T {
  const selected = provider?.trim().toLowerCase() || 'anthropic';
  if (selected === 'anthropic') return anthropic;
  if (selected === 'ollama') return ollama;
  if (selected === 'gemini' && gemini !== undefined) return gemini;
  throw new Error(
    'AI_PROVIDER must be anthropic, ollama or a registered gemini provider.',
  );
}
