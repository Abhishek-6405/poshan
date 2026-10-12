import type { PrismaClient } from '@prisma/client';
import { isPlainFastingStaple } from '@poshan/shared';

const FASTING_MODES = ['NAVRATRI', 'EKADASHI', 'UPVAS'];
const FASTING_FOODS = [
  ['Kuttu roti', 280, 9, 55, 3, 'Kuttu flour'],
  ['Rajgira roti', 270, 9, 48, 5, 'Rajgira flour'],
  ['Samak rice', 120, 3, 25, 1, 'Samak rice'],
  ['Kuttu cheela', 180, 7, 25, 6, 'Kuttu flour'],
  ['Rajgira porridge', 140, 5, 22, 4, 'Rajgira'],
  ['Samak khichdi', 130, 3, 24, 3, 'Samak rice'],
  ['Upvas potato', 110, 2, 20, 3, 'Potato'],
  ['Upvas sweet potato', 120, 2, 24, 2, 'Sweet potato'],
  ['Upvas lauki', 60, 2, 7, 3, 'Bottle gourd'],
  ['Upvas pumpkin', 70, 2, 10, 3, 'Pumpkin'],
  ['Upvas paneer', 265, 18, 4, 20, 'Paneer'],
  ['Upvas curd bowl', 62, 4, 5, 3, 'Curd'],
  ['Upvas fruit bowl', 70, 1, 17, 0.2, 'Seasonal fruit'],
  ['Roasted makhana', 350, 10, 73, 1, 'Makhana'],
  ['Peanut sundal (upvas)', 320, 15, 12, 25, 'Peanuts'],
  ['Kuttu idli', 160, 5, 30, 2, 'Kuttu flour'],
  ['Samak dosa', 170, 4, 28, 5, 'Samak rice'],
  ['Rajgira chilla', 190, 7, 29, 5, 'Rajgira flour'],
  ['Upvas skim milk', 35, 3.5, 5, 0.2, 'Skim milk'],
  ['Upvas low fat paneer', 150, 20, 4, 6, 'Low fat paneer'],
  ['Upvas plain yogurt', 55, 5, 5, 1.5, 'Plain yogurt'],
] as const;

export async function seedPlanning(prisma: PrismaClient) {
  for (const [
    nameEn,
    energyKcal,
    proteinG,
    carbsG,
    fatG,
    ingredient,
  ] of FASTING_FOODS) {
    const sourceRef = `fasting-placeholder:${nameEn.toLowerCase().replace(/[^a-z]+/g, '-')}`;
    const existing = await prisma.food.findUnique({
      where: { source_sourceRef: { source: 'CUSTOM', sourceRef } },
    });
    if (existing && existing.dataStatus !== 'ESTIMATED') continue;
    const dairy = /paneer|curd|milk|yogurt/.test(nameEn.toLowerCase());
    const data = {
      nameEn,
      isIndian: true,
      isVerified: false,
      isVegetarian: true,
      isVegan: !dairy,
      isJain: !/potato/.test(nameEn.toLowerCase()),
      festivalModes: FASTING_MODES,
      verificationNote:
        'Estimated recipe, price and micronutrients; fasting ingredients need review. No onion, garlic or regular salt assumed.',
      estimatedPriceInr: dairy ? 30 : 15,
      ingredients: [{ name: ingredient, grams: 100 }],
    };
    const food = await prisma.food.upsert({
      where: { source_sourceRef: { source: 'CUSTOM', sourceRef } },
      create: { ...data, source: 'CUSTOM', sourceRef },
      update: data,
    });
    await prisma.foodNutrient.upsert({
      where: { foodId: food.id },
      create: {
        foodId: food.id,
        energyKcal,
        proteinG,
        carbsG,
        fatG,
        fiberG: 2,
      },
      update: { energyKcal, proteinG, carbsG, fatG, fiberG: 2 },
    });
    for (const unit of [
      { name: 'plate', gramsPerUnit: 150, isDefault: true },
      { name: 'g', gramsPerUnit: 1, isDefault: false },
    ]) {
      await prisma.servingUnit.upsert({
        where: { foodId_name: { foodId: food.id, name: unit.name } },
        create: { ...unit, foodId: food.id },
        update: unit,
      });
    }
  }
  const rows = await prisma.food.findMany({
    where: {
      OR: [
        { sourceRef: { contains: 'placeholder:' } },
        { sourceRef: { startsWith: 'world:' } },
      ],
    },
    include: { nutrients: true, servingUnits: true },
  });
  for (const row of rows) {
    if (!row.nutrients || row.dataStatus !== 'ESTIMATED') continue;
    const name = row.nameEn.toLowerCase();
    const dairy = /paneer|curd|milk|yogurt|lassi/.test(name);
    const pulse = /dal|chana|chickpea|rajma|lentil|soy/.test(name);
    const raw = isPlainFastingStaple(row.nameEn);
    const safeFasting = raw && !row.containsEgg && !row.containsMeat;
    await prisma.food.update({
      where: { id: row.id },
      data: {
        estimatedPriceInr:
          row.estimatedPriceInr ?? (dairy ? 30 : row.containsMeat ? 70 : 15),
        festivalModes:
          safeFasting || row.sourceRef?.startsWith('fasting-placeholder:')
            ? FASTING_MODES
            : [],
        ingredients: row.ingredients ?? [
          {
            name: `${row.nameEn}${raw ? '' : ' (prepared; ingredient breakdown unavailable)'}`,
            grams: 100,
          },
        ],
        isVerified: false,
        verificationNote: row.verificationNote?.includes(
          'Micronutrients and prices are category estimates',
        )
          ? row.verificationNote
          : `${row.verificationNote ?? 'Placeholder nutrition.'} Micronutrients and prices are category estimates, not verified; needs review.`,
      },
    });
    await prisma.foodNutrient.update({
      where: { foodId: row.id },
      data: {
        ironMg: row.nutrients.ironMg ?? (pulse ? 2.5 : dairy ? 0.2 : 1),
        calciumMg: row.nutrients.calciumMg ?? (dairy ? 150 : pulse ? 50 : 30),
        vitaminB12Mcg:
          row.nutrients.vitaminB12Mcg ??
          (dairy ? 0.5 : row.containsEgg || row.containsMeat ? 1 : null),
        vitaminDMcg: row.nutrients.vitaminDMcg ?? (row.containsEgg ? 2 : null),
      },
    });
  }
  await prisma.buddyShopItem.upsert({
    where: { code: 'mango-season' },
    create: {
      code: 'mango-season',
      name: 'Mango Season outfit',
      slot: 'outfit',
      price: 100,
      color: '#F6A93B',
    },
    update: {},
  });
}
