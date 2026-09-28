import { FoodSource } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { toFoodSummary, type FoodRow } from './foods.mappers';
import { FoodsService } from './foods.service';
import {
  OFF_TIMEOUT_MS,
  OpenFoodFactsClient,
  type OffLookupResult,
} from './open-food-facts.client';
import {
  dietTagsFromOff,
  parseOpenFoodFactsProduct,
  servingGrams,
} from './open-food-facts.parser';

const USER_ID = '11111111-1111-1111-1111-111111111111';
const BARCODE = '8901058851298';

function foodRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '33333333-3333-3333-3333-333333333333',
    nameEn: 'Masala Oats',
    nameHi: null,
    nameMr: null,
    aliases: [],
    brand: 'Saffola',
    source: FoodSource.OPEN_FOOD_FACTS,
    sourceRef: BARCODE,
    barcode: BARCODE,
    isVerified: false,
    isIndian: false,
    isVegetarian: true,
    isVegan: false,
    isJain: false,
    containsEgg: false,
    containsMeat: false,
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    nutrients: {
      id: 'n1',
      foodId: '33333333-3333-3333-3333-333333333333',
      energyKcal: 390,
      proteinG: 11,
      carbsG: 63,
      fatG: 10,
      fiberG: 9,
      sugarG: 2,
      sodiumMg: 800,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    servingUnits: [
      {
        id: 'u1',
        foodId: 'x',
        name: 'g',
        gramsPerUnit: 1,
        isDefault: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'u2',
        foodId: 'x',
        name: 'serving',
        gramsPerUnit: 40,
        isDefault: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    favorites: [],
    ...overrides,
  };
}

const GOOD_PRODUCT = {
  product_name: 'Masala Oats',
  brands: 'Saffola, Marico',
  nutriments: {
    'energy-kcal_100g': 390,
    proteins_100g: 11,
    carbohydrates_100g: 63,
    fat_100g: 10,
    fiber_100g: 9,
    sugars_100g: 2,
    sodium_100g: 0.8,
  },
  ingredients_analysis_tags: ['en:vegetarian', 'en:maybe-vegan'],
  allergens_tags: ['en:gluten'],
  serving_quantity: 40,
  product_quantity: 500,
  product_quantity_unit: 'g',
};

describe('FoodsService barcode lookup', () => {
  const prisma = {
    food: { findUnique: jest.fn(), create: jest.fn() },
    userProfile: { findUnique: jest.fn() },
  };
  const offClient = {
    fetchProduct: jest.fn<Promise<OffLookupResult>, [string]>(),
  };
  let service: FoodsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.userProfile.findUnique.mockResolvedValue({ dietType: 'VEGETARIAN' });
    service = new FoodsService(
      prisma as unknown as PrismaService,
      offClient as unknown as OpenFoodFactsClient,
    );
  });

  it('returns a cached product from our database without calling Open Food Facts', async () => {
    prisma.food.findUnique.mockResolvedValue(foodRow());
    const result = await service.lookupBarcode(USER_ID, BARCODE);
    expect(result.found).toBe(true);
    expect(result.found && result.from).toBe('database');
    expect(offClient.fetchProduct).not.toHaveBeenCalled();
  });

  it('returns NOT_FOUND when Open Food Facts does not know the barcode', async () => {
    prisma.food.findUnique.mockResolvedValue(null);
    offClient.fetchProduct.mockResolvedValue({ status: 'not_found' });
    const result = await service.lookupBarcode(USER_ID, BARCODE);
    expect(result).toEqual(
      expect.objectContaining({ found: false, reason: 'NOT_FOUND' }),
    );
    expect(prisma.food.create).not.toHaveBeenCalled();
  });

  it('returns INCOMPLETE and saves nothing when nutrition data is missing', async () => {
    prisma.food.findUnique.mockResolvedValue(null);
    offClient.fetchProduct.mockResolvedValue({
      status: 'found',
      product: {
        product_name: 'Mystery snack',
        nutriments: { 'energy-kcal_100g': 450 },
      },
    });
    const result = await service.lookupBarcode(USER_ID, BARCODE);
    expect(result).toEqual(
      expect.objectContaining({ found: false, reason: 'INCOMPLETE' }),
    );
    expect(prisma.food.create).not.toHaveBeenCalled();
  });

  it('returns UNAVAILABLE when Open Food Facts cannot be reached', async () => {
    prisma.food.findUnique.mockResolvedValue(null);
    offClient.fetchProduct.mockResolvedValue({ status: 'unavailable' });
    const result = await service.lookupBarcode(USER_ID, BARCODE);
    expect(result).toEqual(
      expect.objectContaining({ found: false, reason: 'UNAVAILABLE' }),
    );
    expect(prisma.food.create).not.toHaveBeenCalled();
  });

  it('caches a usable product as an unverified OPEN_FOOD_FACTS food', async () => {
    prisma.food.findUnique.mockResolvedValue(null);
    offClient.fetchProduct.mockResolvedValue({
      status: 'found',
      product: GOOD_PRODUCT,
    });
    prisma.food.create.mockResolvedValue(foodRow());

    const result = await service.lookupBarcode(USER_ID, BARCODE);

    expect(result.found && result.from).toBe('open_food_facts');
    const data = prisma.food.create.mock.calls[0][0].data;
    expect(data).toEqual(
      expect.objectContaining({
        barcode: BARCODE,
        source: FoodSource.OPEN_FOOD_FACTS,
        isVerified: false,
        isVegetarian: true,
        isVegan: false,
      }),
    );
    expect(data.nutrients.create).toEqual(
      expect.objectContaining({ energyKcal: 390, proteinG: 11, sodiumMg: 800 }),
    );
  });
});

describe('Open Food Facts parser', () => {
  it('rejects products with no name', () => {
    expect(
      parseOpenFoodFactsProduct(BARCODE, {
        ...GOOD_PRODUCT,
        product_name: '  ',
      }),
    ).toBeNull();
  });

  it('rejects implausible values', () => {
    expect(
      parseOpenFoodFactsProduct(BARCODE, {
        ...GOOD_PRODUCT,
        nutriments: {
          'energy-kcal_100g': 2000,
          proteins_100g: 1,
          carbohydrates_100g: 1,
          fat_100g: 1,
        },
      }),
    ).toBeNull();
  });

  it('converts kJ to kcal when kcal is missing', () => {
    const draft = parseOpenFoodFactsProduct(BARCODE, {
      product_name: 'Juice',
      quantity: '1 l',
      nutriments: {
        energy_100g: 184,
        proteins_100g: 0,
        carbohydrates_100g: 11,
        fat_100g: 0,
      },
    });
    expect(draft?.nutrients.energyKcal).toBeCloseTo(44, 0);
    expect(draft?.servingUnits.map((u) => u.name)).toEqual(['g', 'ml']);
  });

  it('never marks egg or meat products as vegetarian', () => {
    expect(
      dietTagsFromOff({
        ingredients_analysis_tags: ['en:vegetarian'],
        allergens_tags: ['en:eggs'],
      }),
    ).toEqual(
      expect.objectContaining({ isVegetarian: false, containsEgg: true }),
    );
    expect(
      dietTagsFromOff({ ingredients_analysis_tags: ['en:non-vegetarian'] }),
    ).toEqual(
      expect.objectContaining({ isVegetarian: false, containsMeat: true }),
    );
  });
});

describe('Open Food Facts default units', () => {
  const nutriments = {
    'energy-kcal_100g': 539,
    proteins_100g: 6.3,
    carbohydrates_100g: 57.5,
    fat_100g: 30.9,
  };
  const units = (draft: ReturnType<typeof parseOpenFoodFactsProduct>) =>
    draft?.servingUnits.map(
      (u) => `${u.name}:${u.gramsPerUnit}${u.isDefault ? '*' : ''}`,
    );

  it('defaults to grams, not the whole pack, when there is no serving size (Nutella case)', () => {
    const draft = parseOpenFoodFactsProduct(BARCODE, {
      product_name: 'Nutella',
      nutriments,
      product_quantity: 400,
      product_quantity_unit: 'g',
      serving_quantity_unit: 'g',
    });
    expect(units(draft)).toEqual(['g:1*', 'pack:400']);
  });

  it('uses serving_quantity as the default serving and keeps pack as an option', () => {
    const draft = parseOpenFoodFactsProduct(BARCODE, {
      product_name: 'Nutella',
      nutriments,
      serving_quantity: '15',
      product_quantity: 400,
    });
    expect(units(draft)).toEqual(['serving:15*', 'g:1', 'pack:400']);
  });

  it('reads the serving from text like "30 g (2 biscuits)"', () => {
    expect(servingGrams({ serving_size: '30 g (2 biscuits)' })).toBe(30);
    expect(servingGrams({ serving_size: '12,5 g' })).toBe(12.5);
    expect(servingGrams({ serving_size: '1 biscuit' })).toBeNull();
  });

  it('ignores a serving bigger than the pack', () => {
    const draft = parseOpenFoodFactsProduct(BARCODE, {
      product_name: 'Odd data',
      nutriments,
      serving_quantity: 500,
      product_quantity: 100,
    });
    expect(units(draft)).toEqual(['g:1*', 'pack:100']);
  });

  it('never returns pack as the default unit from the API, even for old cached data', () => {
    const row = {
      id: '33333333-3333-3333-3333-333333333333',
      nameEn: 'Old cache',
      nameHi: null,
      nameMr: null,
      aliases: [],
      brand: null,
      source: FoodSource.OPEN_FOOD_FACTS,
      barcode: BARCODE,
      isVerified: false,
      isIndian: false,
      isVegetarian: false,
      isVegan: false,
      isJain: false,
      containsEgg: false,
      containsMeat: false,
      nutrients: null,
      favorites: [],
      servingUnits: [
        { id: 'p', name: 'pack', gramsPerUnit: 400, isDefault: true },
        { id: 'g', name: 'g', gramsPerUnit: 1, isDefault: false },
      ],
    } as unknown as FoodRow;
    expect(toFoodSummary(row, null).defaultUnit?.name).toBe('g');
  });
});

describe('Open Food Facts diet tags from labels', () => {
  it('sets vegetarian from the label, not vegan, for Nutella-style data', () => {
    expect(
      dietTagsFromOff({
        labels_tags: ['en:vegetarian', 'en:no-gluten'],
        ingredients_analysis_tags: [
          'en:palm-oil',
          'en:non-vegan',
          'en:vegetarian',
        ],
        allergens_tags: ['en:milk', 'en:nuts'],
      }),
    ).toEqual({
      isVegetarian: true,
      isVegan: false,
      isJain: false,
      containsEgg: false,
      containsMeat: false,
    });
  });

  it('sets vegan (and vegetarian) from a clear vegan label', () => {
    expect(dietTagsFromOff({ labels_tags: ['en:vegan'] })).toEqual(
      expect.objectContaining({ isVegan: true, isVegetarian: true }),
    );
  });

  it('keeps unclear or conflicting data as unknown', () => {
    const maybe = dietTagsFromOff({
      ingredients_analysis_tags: [
        'en:maybe-vegan',
        'en:vegetarian-status-unknown',
      ],
    });
    expect(maybe).toEqual({
      isVegetarian: false,
      isVegan: false,
      isJain: false,
      containsEgg: false,
      containsMeat: false,
    });
    expect(
      dietTagsFromOff({
        labels_tags: ['en:vegan'],
        allergens_tags: ['en:milk'],
      }).isVegan,
    ).toBe(false);
    expect(
      dietTagsFromOff({
        labels_tags: ['en:vegetarian'],
        ingredients_analysis_tags: ['en:non-vegetarian'],
      }).isVegetarian,
    ).toBe(false);
  });

  it('marks Jain only with an explicit Jain label on a vegetarian product', () => {
    expect(
      dietTagsFromOff({ labels_tags: ['en:jain', 'en:vegetarian'] }).isJain,
    ).toBe(true);
    expect(
      dietTagsFromOff({ labels_tags: ['en:jain'], allergens_tags: ['en:eggs'] })
        .isJain,
    ).toBe(false);
    expect(dietTagsFromOff({ labels_tags: ['en:vegetarian'] }).isJain).toBe(
      false,
    );
  });
});

describe('OpenFoodFactsClient', () => {
  const client = new OpenFoodFactsClient();
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('sends a User-Agent and a timeout signal', async () => {
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ status: 1, product: GOOD_PRODUCT })),
    );
    const result = await client.fetchProduct(BARCODE);

    expect(result.status).toBe('found');
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(`/api/v2/product/${BARCODE}.json`);
    expect((init.headers as Record<string, string>)['User-Agent']).toMatch(
      /^Poshan\//,
    );
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(OFF_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
  });

  it('maps a 404 to not_found', async () => {
    fetchSpy.mockResolvedValue(new Response('{"status":0}', { status: 404 }));
    expect(await client.fetchProduct(BARCODE)).toEqual({ status: 'not_found' });
  });

  it('maps a network error or timeout to unavailable', async () => {
    fetchSpy.mockRejectedValue(
      new DOMException('The operation timed out.', 'TimeoutError'),
    );
    expect(await client.fetchProduct(BARCODE)).toEqual({
      status: 'unavailable',
    });
  });
});
