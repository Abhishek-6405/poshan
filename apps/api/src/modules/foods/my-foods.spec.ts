import {
  foodIcon,
  hasEnergyMismatch,
  MyFoodInputSchema,
  myFoodPer100g,
  FOOD_ICONS,
  FOOD_ILLUSTRATIONS,
} from '@poshan/shared';
import { FoodsService } from './foods.service';
import { PrismaService } from '../../prisma/prisma.service';
import { OpenFoodFactsClient } from './open-food-facts.client';

describe('Food icons and private food validation', () => {
  it.each([
    ['chapati', 'flatbread'],
    ['पोळी', 'flatbread'],
    ['रोटी', 'flatbread'],
    ['वेज बिर्याणी', 'curry-rice'],
    ['चावल', 'rice'],
    ['डाळ', 'pot'],
    ['चहा', 'teapot'],
    ['दूध', 'milk'],
    ['अंडा', 'egg'],
    ['कोंबडी', 'poultry'],
    ['मटन', 'meat'],
    ['कोळंबी', 'shrimp'],
    ['पनीर', 'cheese'],
    ['समोसा', 'dumpling'],
    ['लाडू', 'dango'],
    ['सफरचंद', 'apple'],
    ['केळी', 'banana'],
    ['आंबा', 'mango'],
    ['आम', 'mango'],
    ['Pineapple', 'pineapple'],
    ['Eggplant', 'eggplant'],
    ['aloo sabzi', 'shallow-pan'],
    ['dal tadka', 'pot'],
    ['Nutella', 'jar'],
    ['chicken curry', 'pot'],
    ['पालक पनीर', 'cheese'],
    ['दही भात', 'rice'],
    ['वडा पाव', 'vada-pav'],
    ['पाव भाजी', 'pav-bhaji'],
    ['भेंडी', 'shallow-pan'],
    ['गोभी', 'broccoli'],
    ['गुलाब जामुन', 'dango'],
    ['aloo samosa', 'dumpling'],
    ['chicken pakora', 'falafel'],
    ['chicken fried rice', 'curry-rice'],
    ['aloo paratha', 'flatbread'],
    ['Chettinad chicken', 'poultry'],
    ['Chicken and corn open sandwich', 'sandwich'],
    ['Chicken and cheese souffle', 'pie'],
    ['Masala chai', 'teapot'],
    ['Idli', 'idli'],
    ['चिकन सॅन्डविच', 'sandwich'],
    ['अंडा भुर्जी', 'cooking'],
    ['चिकन फ्रँकी', 'burrito'],
    ['आलू सब्जी', 'shallow-pan'],
    ['पास्ता', 'spaghetti'],
    ['ढोकळा', 'dhokla'],
  ])('maps %s to %s', (name, icon) => expect(foodIcon({ name })).toBe(icon));

  it.each([...new Set(FOOD_ICONS)])(
    'keeps saved icon %s resolvable',
    (iconId) => {
      expect(FOOD_ILLUSTRATIONS).toContain(foodIcon({ iconId }));
    },
  );

  it('uses boundaries in all languages and dish forms before ingredients', () => {
    expect(foodIcon({ name: 'Crabapple' })).toBe('plate');
    expect(foodIcon({ nameEn: 'Chicken', nameHi: 'चिकन सैंडविच' })).toBe(
      'sandwich',
    );
    expect(foodIcon({ nameMr: 'पनीर रोल' })).toBe('burrito');
    expect(foodIcon({ nameHi: 'अंडा भुर्जी' })).toBe('cooking');
    expect(foodIcon({ nameEn: 'Paneer soup' })).toBe('bowl');
    expect(foodIcon({ nameEn: 'Prawn salad' })).toBe('salad');
  });

  it('uses custom icon, then group, then plate', () => {
    expect(foodIcon({ name: 'rice', iconId: 'apple' })).toBe('apple');
    expect(foodIcon({ name: 'unknown', foodGroup: 'fruit' })).toBe('apple');
    expect(foodIcon({ name: 'unknown' })).toBe('plate');
    expect(foodIcon({ iconId: 'flatbread' })).toBe('flatbread');
    expect(foodIcon({ iconId: 'bowl' })).toBe('bowl');
    expect(foodIcon({ name: 'Rajma', iconId: 'beans' })).toBe('beans');
    expect(foodIcon({ iconId: 'chicken-curry' })).toBe('poultry');
    expect(foodIcon({ iconId: 'roti' })).toBe('flatbread');
    expect(foodIcon({ iconId: 'packet' })).toBe('cookie');
  });

  const input = {
    name: 'My snack',
    iconId: 'flatbread',
    servingName: 'piece',
    servingGrams: 40,
    energyKcal: 100,
    proteinG: 3,
    carbsG: 15,
    fatG: 3,
  } as const;
  it('converts serving nutrition to per 100 g', () => {
    expect(myFoodPer100g(MyFoodInputSchema.parse(input))).toMatchObject({
      energyKcal: 250,
      proteinG: 7.5,
    });
  });
  it.each([
    { energyKcal: -1 },
    { energyKcal: 361 },
    { proteinG: 41 },
    { fatG: -1 },
    { servingGrams: 0 },
  ])('rejects impossible values %s', (changes) => {
    expect(MyFoodInputSchema.safeParse({ ...input, ...changes }).success).toBe(
      false,
    );
  });
  it('warns without rejecting inconsistent energy', () => {
    const value = { ...input, energyKcal: 200 };
    expect(MyFoodInputSchema.safeParse(value).success).toBe(true);
    expect(hasEnergyMismatch(value)).toBe(true);
  });
});

describe('Private food ownership', () => {
  const database = {
    $queryRaw: jest.fn(),
    mealLog: { findMany: jest.fn() },
    userProfile: { findUnique: jest.fn().mockResolvedValue(null) },
    food: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    foodFavorite: { upsert: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new FoodsService(
    database as unknown as PrismaService,
    {} as OpenFoodFactsClient,
  );
  beforeEach(() => {
    jest.clearAllMocks();
    database.food.findUnique.mockResolvedValue({
      id: 'private-food',
      ownerId: 'user-b',
      deletedAt: null,
    });
    database.food.findFirst.mockResolvedValue(null);
    database.$transaction.mockImplementation(
      (operation: (value: typeof database) => unknown) => operation(database),
    );
  });
  it('does not disclose another user food by id', async () => {
    await expect(service.getById('user-a', 'private-food')).rejects.toThrow(
      'Food not found',
    );
  });
  it('ranks an own name match above public food and excludes foreign rows', async () => {
    const base = {
      nameEn: 'My snack',
      nameHi: null,
      nameMr: null,
      aliases: [],
      isVerified: false,
      isVegetarian: true,
      isVegan: true,
      isJain: true,
      containsMeat: false,
      containsEgg: false,
      festivalModes: [],
      nutrients: null,
      servingUnits: [],
      favorites: [],
    };
    database.$transaction.mockResolvedValue([
      null,
      [{ id: 'public' }, { id: 'own' }],
    ]);
    database.food.findMany.mockResolvedValue([
      { ...base, id: 'public', ownerId: null },
      { ...base, id: 'own', ownerId: 'user-a' },
      { ...base, id: 'foreign', ownerId: 'user-b' },
    ]);
    const result = await service.search('user-a', { q: 'My snack', limit: 20 });
    expect(result.items.map((food) => food.id)).toEqual(['own', 'public']);
  });
  it('reads history only for the owner and skips deleted or foreign foods', async () => {
    database.mealLog.findMany.mockResolvedValue([
      {
        loggedAt: new Date(),
        items: [
          { food: { ownerId: 'user-b' } },
          { food: { deletedAt: new Date() } },
        ],
      },
    ]);
    const history = await service.history('user-a');
    expect(history.recent).toEqual([]);
    expect(history.picks).toEqual([]);
    expect(database.mealLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-a', deletedAt: null } }),
    );
  });
  it('does not favorite another user food', async () => {
    await expect(service.addFavorite('user-a', 'private-food')).rejects.toThrow(
      'Food not found',
    );
    expect(database.foodFavorite.upsert).not.toHaveBeenCalled();
  });
  it('scopes lists to the requesting user', async () => {
    database.food.findMany.mockResolvedValue([]);
    await service.listOwn('user-a');
    expect(database.food.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ownerId: 'user-a', deletedAt: null },
      }),
    );
  });
  it('does not edit another user food', async () => {
    await expect(
      service.saveOwn(
        'user-a',
        {
          name: 'Snack',
          iconId: 'plate',
          servingName: 'piece',
          servingGrams: 40,
          energyKcal: 100,
          proteinG: 0,
          carbsG: 25,
          fatG: 0,
        },
        'private-food',
      ),
    ).rejects.toThrow('Food not found');
    expect(database.food.update).not.toHaveBeenCalled();
  });
  it('does not delete another user food', async () => {
    database.food.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.deleteOwn('user-a', 'private-food')).rejects.toThrow(
      'Food not found',
    );
    expect(database.food.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'private-food', ownerId: 'user-a', deletedAt: null },
      }),
    );
  });
});
