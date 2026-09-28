import {
  calculatePortionNutrition,
  gramsForPortion,
  nutrientsForGrams,
  roundGrams,
  roundNutrientsForDisplay,
  sortPortionUnits,
} from '@poshan/shared';

const ROTI_PER_100G = {
  energyKcal: 297,
  proteinG: 9.5,
  carbsG: 51,
  fatG: 5.5,
  fiberG: 5.2,
};

describe('Nutrition calculation', () => {
  it('grams = quantity x gramsPerUnit', () => {
    expect(gramsForPortion(2, 40)).toBe(80);
    expect(gramsForPortion(1.5, 150)).toBe(225);
  });

  it('treats negative or invalid quantities as zero', () => {
    expect(gramsForPortion(-1, 40)).toBe(0);
    expect(gramsForPortion(Number.NaN, 40)).toBe(0);
  });

  it('nutrient = per-100 g value x grams / 100', () => {
    const n = nutrientsForGrams(ROTI_PER_100G, 80);
    expect(n.energyKcal).toBeCloseTo(237.6);
    expect(n.proteinG).toBeCloseTo(7.6);
    expect(n.carbsG).toBeCloseTo(40.8);
    expect(n.fatG).toBeCloseTo(4.4);
    expect(n.fiberG).toBeCloseTo(4.16);
  });

  it('keeps missing optional nutrients as null', () => {
    const n = nutrientsForGrams(ROTI_PER_100G, 80);
    expect(n.sugarG).toBeNull();
    expect(n.sodiumMg).toBeNull();
  });

  it('rounds kcal to whole numbers and grams to 1 decimal below 10', () => {
    expect(roundGrams(7.64)).toBe(7.6);
    expect(roundGrams(40.8)).toBe(41);
    const display = roundNutrientsForDisplay(
      nutrientsForGrams(ROTI_PER_100G, 80),
    );
    expect(display).toEqual({
      energyKcal: 238,
      proteinG: 7.6,
      carbsG: 41,
      fatG: 4.4,
      fiberG: 4.2,
      sugarG: null,
      sodiumMg: null,
    });
  });

  it('calculates a full portion: 2 rotis', () => {
    const result = calculatePortionNutrition(ROTI_PER_100G, 2, 40);
    expect(result.grams).toBe(80);
    expect(result.display.energyKcal).toBe(238);
    expect(result.exact.energyKcal).toBeCloseTo(237.6);
  });

  it('handles 1 katori of dal (150 g) and sodium in mg', () => {
    const result = calculatePortionNutrition(
      { energyKcal: 120, proteinG: 1, carbsG: 10, fatG: 8, sodiumMg: 1200 },
      1,
      15,
    );
    expect(result.display.sodiumMg).toBe(180);
    expect(result.display.energyKcal).toBe(18);
  });

  it('orders units katori, plate, piece ... g, ml', () => {
    const sorted = sortPortionUnits([
      { name: 'g' },
      { name: 'piece' },
      { name: 'katori' },
      { name: 'ml' },
      { name: 'spoon' },
    ]);
    expect(sorted.map((u) => u.name)).toEqual([
      'katori',
      'piece',
      'spoon',
      'g',
      'ml',
    ]);
  });
});
