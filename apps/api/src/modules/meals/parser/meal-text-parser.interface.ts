import type { ParsedMealSuggestion } from '@poshan/shared';

export const MEAL_TEXT_PARSER = Symbol('MEAL_TEXT_PARSER');

/** Turns free text into food suggestions the user confirms before saving. Swappable per provider. */
export interface MealTextParser {
  parse(userId: string, text: string): Promise<ParsedMealSuggestion[]>;
}
