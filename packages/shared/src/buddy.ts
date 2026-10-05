import { z } from 'zod';

export const BuddyTypeSchema = z.enum([
  'MANGO',
  'KELA',
  'CHIKOO',
  'AMROOD',
  'JAMUN',
  'NARIYAL',
  'SANTRA',
  'ANAAR',
]);
export type BuddyType = z.infer<typeof BuddyTypeSchema>;
export const BUDDIES: Record<
  BuddyType,
  { label: string; description: string }
> = {
  MANGO: {
    label: 'Mango',
    description:
      'Sunny and cheerful. Loves a good thali and cheers loudly for every win.',
  },
  KELA: {
    label: 'Kela',
    description:
      'Playful and kind. Always ready for your next little adventure.',
  },
  CHIKOO: {
    label: 'Chikoo',
    description: 'Calm and cosy. A steady friend for your everyday check-ins.',
  },
  AMROOD: {
    label: 'Amrood',
    description: 'Fresh and curious. Makes every small step feel special.',
  },
  JAMUN: {
    label: 'Jamun',
    description: 'Quietly confident. Here to celebrate your steady habits.',
  },
  NARIYAL: {
    label: 'Nariyal',
    description: 'Warm and dependable. Your little island of encouragement.',
  },
  SANTRA: {
    label: 'Santra',
    description: 'Bright and bubbly. Brings sunshine to your daily thali.',
  },
  ANAAR: {
    label: 'Anaar',
    description:
      'Big-hearted and spirited. Every check-in is worth celebrating.',
  },
};
export function defaultBuddyName(type: BuddyType): string {
  return `${BUDDIES[type].label} ji`;
}
export const BuddySettingsSchema = z.object({
  buddyType: BuddyTypeSchema.default('MANGO'),
  buddyName: z.string().trim().min(1).max(40).default('Mango ji'),
});
export type BuddySettings = z.infer<typeof BuddySettingsSchema>;
export const KatoriSizeSchema = z.enum(['SMALL', 'MEDIUM', 'LARGE']);
export type KatoriSize = z.infer<typeof KatoriSizeSchema>;
export const KATORI_GRAMS: Record<KatoriSize, number> = {
  SMALL: 100,
  MEDIUM: 150,
  LARGE: 200,
};
// Each food keeps its density-specific medium portion; the preference scales it.
export function katoriGrams(
  baseGrams: number,
  size: KatoriSize = 'MEDIUM',
): number {
  return (baseGrams * KATORI_GRAMS[size]) / KATORI_GRAMS.MEDIUM;
}
