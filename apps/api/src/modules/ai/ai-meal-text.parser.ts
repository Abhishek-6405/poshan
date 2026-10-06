import { Injectable } from '@nestjs/common';
import type { ParsedMealSuggestion } from '@poshan/shared';
import { AiService } from './ai.service';
import { RuleBasedMealTextParser } from '../meals/parser/rule-based-meal-text.parser';
import type { MealTextParser } from '../meals/parser/meal-text-parser.interface';

@Injectable()
export class AiMealTextParser implements MealTextParser {
  constructor(
    private readonly ai: AiService,
    private readonly fallback: RuleBasedMealTextParser,
  ) {}

  async parse(userId: string, text: string): Promise<ParsedMealSuggestion[]> {
    try {
      return await this.ai.parseMealText(userId, text);
    } catch {
      return this.fallback.parse(userId, text);
    }
  }
}
