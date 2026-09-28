import { parseMealText } from '@poshan/shared';

const simple = (text: string) =>
  parseMealText(text).map(({ quantity, unit, foodQuery }) => ({
    quantity,
    unit,
    foodQuery,
  }));

describe('Meal text parser: English', () => {
  it('"2 roti, 1 katori dal"', () => {
    expect(simple('2 roti, 1 katori dal')).toEqual([
      { quantity: 2, unit: null, foodQuery: 'roti' },
      { quantity: 1, unit: 'katori', foodQuery: 'dal' },
    ]);
  });

  it('"a glass of milk and 2 idli"', () => {
    expect(simple('a glass of milk and 2 idli')).toEqual([
      { quantity: 1, unit: 'glass', foodQuery: 'milk' },
      { quantity: 2, unit: null, foodQuery: 'idli' },
    ]);
  });

  it('glued grams and trailing quantities: "100g paneer", "roti 2"', () => {
    expect(simple('100g paneer')).toEqual([
      { quantity: 100, unit: 'g', foodQuery: 'paneer' },
    ]);
    expect(simple('roti 2')).toEqual([
      { quantity: 2, unit: null, foodQuery: 'roti' },
    ]);
  });

  it('merges "poha, 1 plate" into one item', () => {
    expect(simple('poha, 1 plate, and chai')).toEqual([
      { quantity: 1, unit: 'plate', foodQuery: 'poha' },
      { quantity: 1, unit: null, foodQuery: 'chai' },
    ]);
  });

  it('handles fractions, bowls and spoons', () => {
    expect(simple('1/2 bowl rice + 2 tsp ghee')).toEqual([
      { quantity: 0.5, unit: 'katori', foodQuery: 'rice' },
      { quantity: 2, unit: 'spoon', foodQuery: 'ghee' },
    ]);
  });

  it('defaults to 1 when no number is written', () => {
    const [item] = parseMealText('chai');
    expect(item).toEqual(
      expect.objectContaining({
        quantity: 1,
        quantityGiven: false,
        foodQuery: 'chai',
      }),
    );
  });

  it('returns nothing for empty text', () => {
    expect(parseMealText('  ,  and  ')).toEqual([]);
  });
});

describe('Meal text parser: Hinglish', () => {
  it('"do roti aur ek katori dal"', () => {
    expect(simple('do roti aur ek katori dal')).toEqual([
      { quantity: 2, unit: null, foodQuery: 'roti' },
      { quantity: 1, unit: 'katori', foodQuery: 'dal' },
    ]);
  });

  it('"Maine lunch mein do roti aur ek katori dal khayi"', () => {
    expect(simple('Maine lunch mein do roti aur ek katori dal khayi')).toEqual([
      { quantity: 2, unit: null, foodQuery: 'roti' },
      { quantity: 1, unit: 'katori', foodQuery: 'dal' },
    ]);
  });

  it('understands dedh, aadha and teen', () => {
    expect(simple('dedh katori rice, aadha glass lassi, teen idli')).toEqual([
      { quantity: 1.5, unit: 'katori', foodQuery: 'rice' },
      { quantity: 0.5, unit: 'glass', foodQuery: 'lassi' },
      { quantity: 3, unit: null, foodQuery: 'idli' },
    ]);
  });

  it('"ek chammach ghee aur chai piya"', () => {
    expect(simple('ek chammach ghee aur chai piya')).toEqual([
      { quantity: 1, unit: 'spoon', foodQuery: 'ghee' },
      { quantity: 1, unit: null, foodQuery: 'chai' },
    ]);
  });

  it('keeps multi-word dishes together: "ek plate pav bhaji"', () => {
    expect(simple('ek plate pav bhaji')).toEqual([
      { quantity: 1, unit: 'plate', foodQuery: 'pav bhaji' },
    ]);
  });
});
