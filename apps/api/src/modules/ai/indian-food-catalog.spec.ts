import {
  INDIAN_PLACEHOLDER_FOOD_COUNT,
  PLACEHOLDER_NUTRITION_NOTE,
} from '../../../prisma/seed-indian-foods';
import { parseIndianNutritionCsv } from '../../../prisma/import-indian-nutrition';

const CSV_HEADER = [
  'food_id',
  'name',
  'name_hi',
  'name_mr',
  'aliases',
  'energy_kcal',
  'protein_g',
  'carbohydrate_g',
  'fat_g',
  'fiber_g',
  'serving_unit',
  'grams_per_unit',
  'is_vegetarian',
  'is_vegan',
  'is_jain',
  'contains_egg',
  'contains_meat',
].join(',');

describe('Indian food catalogue and local CSV importer', () => {
  it('contains exactly 150 repeat-safe unverified catalogue rows with a placeholder note', () => {
    expect(INDIAN_PLACEHOLDER_FOOD_COUNT).toBe(150);
    expect(PLACEHOLDER_NUTRITION_NOTE).toContain('not verified');
  });

  it('preserves dataset food names and parses the documented nutrition columns', () => {
    const row = parseIndianNutritionCsv(
      `${CSV_HEADER}\nsource-1,"MISAL PAV, Mumbai",मिसळ पाव,मिसळ पाव,misal;usal,650,18,85,22,9,plate,300,true,false,false,false,false`,
    )[0];
    expect(row).toMatchObject({
      food_id: 'source-1',
      name: 'MISAL PAV, Mumbai',
      aliases: 'misal;usal',
      energy_kcal: 650,
      protein_g: 18,
      carbohydrate_g: 85,
      fat_g: 22,
      fiber_g: 9,
      serving_unit: 'plate',
      grams_per_unit: 300,
    });
  });

  it('rejects incomplete nutrition rows instead of importing malformed values', () => {
    expect(() =>
      parseIndianNutritionCsv(
        `${CSV_HEADER}\nsource-1,Food,,,,not-a-number,18,85,22,9,plate,300,true,false,false,false,false`,
      ),
    ).toThrow('Invalid Indian nutrition CSV row 2');
  });
});
