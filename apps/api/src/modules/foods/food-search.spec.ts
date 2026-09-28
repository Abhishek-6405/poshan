import {
  MIN_SEARCH_SCORE,
  matchesDiet,
  rankFoodSearchResults,
  scoreFoodMatch,
  trigramSimilarity,
  type DietTags,
  type RankableFood,
} from '@poshan/shared';

const VEGAN_JAIN: DietTags = {
  isVegetarian: true,
  isVegan: true,
  isJain: true,
  containsEgg: false,
  containsMeat: false,
};
const LACTO: DietTags = {
  isVegetarian: true,
  isVegan: false,
  isJain: false,
  containsEgg: false,
  containsMeat: false,
};
const LACTO_JAIN: DietTags = {
  isVegetarian: true,
  isVegan: false,
  isJain: true,
  containsEgg: false,
  containsMeat: false,
};
const EGG: DietTags = {
  isVegetarian: false,
  isVegan: false,
  isJain: false,
  containsEgg: true,
  containsMeat: false,
};
const MEAT: DietTags = {
  isVegetarian: false,
  isVegan: false,
  isJain: false,
  containsEgg: false,
  containsMeat: true,
};
const UNKNOWN: DietTags = {
  isVegetarian: false,
  isVegan: false,
  isJain: false,
  containsEgg: false,
  containsMeat: false,
};

function food(
  nameEn: string,
  aliases: string[],
  dietTags: DietTags,
  extra: Partial<RankableFood> = {},
): RankableFood {
  return {
    nameEn,
    nameHi: null,
    nameMr: null,
    aliases,
    isVerified: false,
    dietTags,
    ...extra,
  };
}

const FOODS: RankableFood[] = [
  food('Roti', ['chapati', 'phulka', 'roti', 'whole wheat roti'], VEGAN_JAIN, {
    nameHi: 'रोटी',
    nameMr: 'पोळी',
  }),
  food('Ragi roti', ['nachni roti', 'finger millet roti', 'ragi'], VEGAN_JAIN),
  food('Paratha', ['paratha', 'parantha', 'aloo paratha'], LACTO),
  food('Chai', ['tea', 'masala chai', 'milk tea', 'chaha'], LACTO),
  food('Paneer', ['cottage cheese', 'paneer cubes'], LACTO_JAIN),
  food('Boiled egg', ['egg', 'anda', 'hard boiled egg'], EGG),
  food('Omelette', ['omelet', 'egg omelette', 'anda omelette'], EGG),
  food('Chicken curry', ['murgh curry', 'chicken gravy'], MEAT),
  food('Chole', ['chana masala', 'chickpea curry', 'chole masala'], {
    ...VEGAN_JAIN,
    isJain: false,
  }),
];

const names = (items: RankableFood[]) => items.map((f) => f.nameEn);

describe('Search ranking', () => {
  it.each(['chapati', 'phulka', 'Roti', 'CHAPATI'])(
    '"%s" finds roti first',
    (q) => {
      expect(names(rankFoodSearchResults(q, FOODS, null, 5))[0]).toBe('Roti');
    },
  );

  it.each(['chapatti', 'chapti', 'rotti', 'fulka'])(
    'small spelling mistake "%s" still finds roti',
    (q) => {
      expect(names(rankFoodSearchResults(q, FOODS, null, 5))[0]).toBe('Roti');
    },
  );

  it('matches Hindi and Marathi names', () => {
    expect(names(rankFoodSearchResults('रोटी', FOODS, null, 5))[0]).toBe(
      'Roti',
    );
    expect(names(rankFoodSearchResults('पोळी', FOODS, null, 5))[0]).toBe(
      'Roti',
    );
  });

  it('ranks exact matches above partial ones', () => {
    const results = names(rankFoodSearchResults('egg', FOODS, null, 5));
    expect(results[0]).toBe('Boiled egg');
    expect(results).toContain('Omelette');
  });

  it('drops weak matches when a strong match exists', () => {
    // "chai" shares only the "cha" start with "chapati".
    expect(
      scoreFoodMatch(
        'chapati',
        FOODS.find((f) => f.nameEn === 'Chai')!,
      ),
    ).toBeLessThanOrEqual(MIN_SEARCH_SCORE);
    expect(
      names(rankFoodSearchResults('chapati', FOODS, null, 10)),
    ).not.toContain('Chai');
  });

  it('mirrors pg_trgm similarity for simple words', () => {
    expect(trigramSimilarity('roti', 'roti')).toBe(1);
    // 4 shared trigrams out of 7 distinct ones.
    expect(trigramSimilarity('rotti', 'roti')).toBeCloseTo(4 / 7);
  });

  it('respects the limit', () => {
    expect(
      rankFoodSearchResults('a', FOODS, null, 2).length,
    ).toBeLessThanOrEqual(2);
  });
});

describe('Diet tag filtering', () => {
  it('VEGETARIAN excludes egg and meat', () => {
    expect(matchesDiet(LACTO, 'VEGETARIAN')).toBe(true);
    expect(matchesDiet(EGG, 'VEGETARIAN')).toBe(false);
    expect(matchesDiet(MEAT, 'VEGETARIAN')).toBe(false);
  });

  it('EGGETARIAN allows egg but not meat', () => {
    expect(matchesDiet(EGG, 'EGGETARIAN')).toBe(true);
    expect(matchesDiet(LACTO, 'EGGETARIAN')).toBe(true);
    expect(matchesDiet(MEAT, 'EGGETARIAN')).toBe(false);
    expect(matchesDiet({ ...EGG, containsMeat: true }, 'EGGETARIAN')).toBe(
      false,
    );
  });

  it('VEGAN excludes dairy; JAIN needs the Jain tag', () => {
    expect(matchesDiet(LACTO_JAIN, 'VEGAN')).toBe(false);
    expect(matchesDiet(VEGAN_JAIN, 'VEGAN')).toBe(true);
    expect(matchesDiet(LACTO_JAIN, 'JAIN')).toBe(true);
    expect(matchesDiet(LACTO, 'JAIN')).toBe(false);
  });

  it('NON_VEGETARIAN matches everything', () => {
    for (const tags of [LACTO, EGG, MEAT, UNKNOWN]) {
      expect(matchesDiet(tags, 'NON_VEGETARIAN')).toBe(true);
    }
  });

  it('unknown foods never match a strict diet', () => {
    for (const diet of ['VEGETARIAN', 'EGGETARIAN', 'JAIN', 'VEGAN'] as const) {
      expect(matchesDiet(UNKNOWN, diet)).toBe(false);
    }
  });

  it('puts diet-matching foods first without hiding the rest', () => {
    const results = names(
      rankFoodSearchResults('curry', FOODS, 'VEGETARIAN', 10),
    );
    expect(results).toEqual(['Chole', 'Chicken curry']);
  });

  it('keeps an egg search useful for vegetarians (shown, just after matches)', () => {
    const results = names(
      rankFoodSearchResults('egg', FOODS, 'VEGETARIAN', 10),
    );
    expect(results).toContain('Boiled egg');
  });
});
