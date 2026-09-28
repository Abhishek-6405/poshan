import { Injectable } from '@nestjs/common';
import {
  BASE_UNITS,
  parseMealText,
  type FoodDetail,
  type ParsedMealSuggestion,
  type ParsedTextItem,
} from '@poshan/shared';
import { FoodsService } from '../../foods/foods.service';
import type { MealTextParser } from './meal-text-parser.interface';

/** Rule-based English/Hinglish parser: splits text, then matches each piece with food search. */
@Injectable()
export class RuleBasedMealTextParser implements MealTextParser {
  constructor(private readonly foods: FoodsService) {}

  async parse(userId: string, text: string): Promise<ParsedMealSuggestion[]> {
    const items = parseMealText(text);
    return Promise.all(items.map((item) => this.toSuggestion(userId, item)));
  }

  private async toSuggestion(
    userId: string,
    item: ParsedTextItem,
  ): Promise<ParsedMealSuggestion> {
    const food = await this.findFood(userId, item.foodQuery);
    if (!food) {
      return {
        text: item.raw,
        query: item.foodQuery,
        quantity: item.quantity,
        unitName: item.unit,
        unitMatched: false,
        food: null,
      };
    }

    const hasUnit =
      item.unit !== null &&
      (item.unit === 'g' ||
        food.servingUnits.some((u) => u.name === item.unit));
    const unitName = hasUnit ? item.unit! : (food.defaultUnit?.name ?? 'g');
    // "2 nutella" in grams makes no sense; start at 100 g and ask the user to check.
    const baseFallback = !hasUnit && BASE_UNITS.has(unitName);
    return {
      text: item.raw,
      query: item.foodQuery,
      quantity: baseFallback ? 100 : item.quantity,
      unitName,
      unitMatched: item.unit === null ? !baseFallback : hasUnit,
      food,
    };
  }

  /** Best match for the whole phrase, else for its longer words ("poha with peanuts" → poha). */
  private async findFood(
    userId: string,
    query: string,
  ): Promise<FoodDetail | null> {
    const attempts = [
      query,
      ...query.split(' ').filter((w) => w.length >= 3 && w !== query),
    ];
    for (const q of attempts) {
      const { items } = await this.foods.search(userId, { q, limit: 1 });
      const top = items[0];
      if (top) return (await this.foods.getById(userId, top.id)).food;
    }
    return null;
  }
}
