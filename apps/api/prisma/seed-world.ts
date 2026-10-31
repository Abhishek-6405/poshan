import type { PrismaClient } from '@prisma/client';
import { TEAM_QUEST_TEMPLATES } from '@poshan/shared';

const SHOP = [
  ['green-kurta', 'Green kurta', 'outfit', 120, '#2F8F6F'],
  ['saffron-kurta', 'Saffron kurta', 'outfit', 120, '#E8841F'],
  ['diya', 'Diya', 'lamp', 80, '#B8480B'],
  ['paper-lantern', 'Paper lantern', 'lamp', 90, '#E3B230'],
  ['tulsi', 'Tulsi', 'plant', 60, '#3E9B5F'],
  ['marigold', 'Marigold', 'plant', 70, '#F6A93B'],
  ['rangoli', 'Rangoli', 'rug', 150, '#C4476F'],
  ['woven-mat', 'Woven mat', 'rug', 50, '#E3B230'],
  ['cream-wall', 'Cream wall', 'wall', 40, '#FFF1DD'],
  ['mint-wall', 'Mint wall', 'wall', 60, '#DDF1E6'],
  ['terracotta-floor', 'Terracotta floor', 'floor', 60, '#C99173'],
  ['wood-floor', 'Wood floor', 'floor', 80, '#E9C9A0'],
  ['buddy-cap', 'Buddy cap', 'hat', 60, '#D34463'],
  ['dupatta', 'Dupatta', 'outfit', 80, '#DE5E99'],
  ['cricket-jersey', 'Cricket jersey', 'outfit', 120, '#328CB8'],
  ['sunglasses', 'Sunglasses', 'accessory', 80, '#304249'],
  ['cosy-sofa', 'Cosy sofa', 'sofa', 90, '#36958B'],
  ['cloud-bed', 'Cloud bed', 'bed', 90, '#769BCC'],
  ['little-bookshelf', 'Little bookshelf', 'bookshelf', 70, '#B37562'],
] as const;
const QUESTS = [
  ['daily-log', 'Log a meal', 'MEALS', 1],
  ['daily-main', 'Log all main meals', 'MAIN_MEALS', 3],
  ['daily-protein', 'Hit your protein target', 'PROTEIN', 100],
  ['daily-water', 'Drink 8 glasses of water', 'WATER', 2000],
  ['daily-colors', 'Eat 3 colours of vegetables', 'COLORS', 3],
  ['daily-variety', 'Try 3 different foods', 'VARIETY', 3],
] as const;
const FACTS = [
  ['a sabzi mandi', 'Vegetable colours come from different natural pigments.'],
  ['a spice market', 'Turmeric gives many Indian dishes their yellow colour.'],
  ['a fruit stall', 'Guava is eaten both ripe and a little firm.'],
  ['a rice mill', 'Rice comes in many shapes, sizes and varieties.'],
  [
    'a dal shop',
    'Dal is a name used for split pulses and cooked pulse dishes.',
  ],
  ['a coconut grove', 'Coconut is used in both sweet and savoury dishes.'],
  ['a millet farm', 'Ragi is also called finger millet.'],
  ['a peanut stall', 'Peanuts are legumes, like beans and lentils.'],
  [
    'a banana market',
    'Bananas can be used in sweet dishes and savoury recipes.',
  ],
  ['a mango orchard', 'India grows many varieties of mango.'],
  ['a community kitchen', 'Cooking together is a way to share traditions.'],
  ['a curd shop', 'Curd is made by fermenting milk.'],
  ['a roti kitchen', 'Roti is usually made from whole-wheat flour and water.'],
  ['a dosa stall', 'Dosa batter is often made with rice and urad dal.'],
  ['an idli kitchen', 'Idli is cooked with steam.'],
  ['a rajma stall', 'Rajma is a dish made with kidney beans.'],
  ['a chana market', 'Chickpeas are used in chole, salads and snacks.'],
  ['a sesame shop', 'Sesame seeds are used in chutneys and sweets.'],
  ['a leafy-green stall', 'Many leafy greens can be added to dal.'],
  [
    'a tomato market',
    'Tomatoes are botanically fruits and are used like vegetables in cooking.',
  ],
  ['a bhindi farm', 'Bhindi is also known as okra.'],
  ['a ginger stall', 'Ginger is used fresh, dried and powdered.'],
  ['a coriander stall', 'Both coriander leaves and seeds are used in cooking.'],
  ['a saffron shop', 'Saffron comes from the flower of the saffron crocus.'],
  ['a lemon market', 'Lemon juice adds a sour taste to dishes.'],
  [
    'a paneer kitchen',
    'Paneer is a fresh cheese that holds its shape when cooked.',
  ],
  ['a spice garden', 'Black pepper grows on a climbing vine.'],
  ['a poha stall', 'Poha is made from flattened rice.'],
  ['a jowar farm', 'Jowar is also called sorghum.'],
  ['a family kitchen', 'The same dish can have many family recipes.'],
] as const;
const PUZZLES: [string, string[], number, string][] = [
  [
    'Which pulse is used in rajma?',
    ['Kidney beans', 'Chickpeas', 'Peanuts', 'Rice'],
    0,
    'Rajma is made with kidney beans.',
  ],
  [
    'How is idli usually cooked?',
    ['Deep fried', 'Steamed', 'Roasted', 'Grilled'],
    1,
    'Idli batter is steamed in moulds.',
  ],
  [
    'What is poha made from?',
    ['Flattened rice', 'Wheat flour', 'Maize flour', 'Millet flour'],
    0,
    'Poha is flattened rice, softened before cooking.',
  ],
  [
    'Which food is a legume?',
    ['Peanut', 'Coconut', 'Apple', 'Rice'],
    0,
    'Peanuts belong to the legume family.',
  ],
  [
    'Which ingredient gives haldi its colour?',
    ['Turmeric', 'Salt', 'Cumin', 'Pepper'],
    0,
    'Haldi is turmeric, a yellow spice.',
  ],
  [
    'Which dish is usually fermented before cooking?',
    ['Dosa', 'Roti', 'Salad', 'Boiled rice'],
    0,
    'Traditional dosa batter is fermented.',
  ],
  [
    'What is ragi also called?',
    ['Finger millet', 'Pearl millet', 'Sorghum', 'Oats'],
    0,
    'Ragi is finger millet.',
  ],
  [
    'What is jowar also called?',
    ['Sorghum', 'Wheat', 'Barley', 'Rice'],
    0,
    'Jowar is sorghum, a type of millet grain.',
  ],
  [
    'What is paneer?',
    ['Fresh cheese', 'A grain', 'A lentil', 'A spice'],
    0,
    'Paneer is a fresh cheese made from milk.',
  ],
  [
    'What is curd made from?',
    ['Fermented milk', 'Rice water', 'Coconut oil', 'Fruit juice'],
    0,
    'Milk is fermented to make curd.',
  ],
  [
    'Which dal is also called red lentil?',
    ['Masoor', 'Urad', 'Chana', 'Toor'],
    0,
    'Masoor dal is also called red lentil.',
  ],
  [
    'Which food usually contributes more protein per 100 g?',
    ['Paneer', 'Cucumber', 'Apple', 'Banana'],
    0,
    'Paneer contains more protein per 100 g than these fruits and vegetables.',
  ],
  [
    'A portion weighs 50 g. How much of its per-100 g nutrition does it contain?',
    ['Half', 'Double', 'All', 'One quarter'],
    0,
    '50 g is half of 100 g.',
  ],
  [
    'Two 40 g rotis weigh about how much?',
    ['80 g', '40 g', '100 g', '120 g'],
    0,
    'Two times 40 g is 80 g.',
  ],
  [
    'Which is a whole-fruit snack?',
    ['Guava', 'Fruit syrup', 'Sugar', 'Oil'],
    0,
    'Guava is a fruit that can be eaten whole.',
  ],
  [
    'Which part of coriander is used in cooking?',
    ['Leaves and seeds', 'Only roots', 'Only bark', 'None'],
    0,
    'Coriander leaves and seeds are both common ingredients.',
  ],
  [
    'What does a katori describe?',
    ['A bowl portion', 'A calorie unit', 'A protein unit', 'A spice'],
    0,
    'A katori is a small bowl; its size can vary.',
  ],
  [
    'What is bhindi called in English?',
    ['Okra', 'Spinach', 'Cabbage', 'Peas'],
    0,
    'Bhindi is okra.',
  ],
  [
    'What is chole usually made with?',
    ['Chickpeas', 'Kidney beans', 'Rice', 'Oats'],
    0,
    'Chole is a chickpea dish.',
  ],
  [
    'Which food is a source of dietary fat?',
    ['Ghee', 'Water', 'Salt', 'Plain tea leaves'],
    0,
    'Ghee is clarified butter and is mostly fat.',
  ],
  [
    'Which combination includes a pulse and a grain?',
    [
      'Dal and rice',
      'Milk and curd',
      'Apple and banana',
      'Cucumber and tomato',
    ],
    0,
    'Dal is a pulse dish and rice is a grain.',
  ],
  [
    'Why can two homemade dals have different nutrition?',
    [
      'Recipes and portions vary',
      'Their names are different',
      'Bowls have no size',
      'Nutrition never changes',
    ],
    0,
    'Ingredients, oil and portion size all affect nutrition.',
  ],
  [
    'Which unit is most precise for comparing portions?',
    ['Grams', 'A vague handful', 'A plate of any size', 'A guess'],
    0,
    'Grams give a measured weight. Household portions are useful estimates.',
  ],
  [
    'Which ingredient is often used in coconut chutney?',
    ['Coconut', 'Apple', 'Wheat', 'Saffron'],
    0,
    'Coconut is the main ingredient in coconut chutney.',
  ],
  [
    'Which is a leafy vegetable?',
    ['Spinach', 'Rice', 'Peanut', 'Mango'],
    0,
    'Spinach is a leafy vegetable.',
  ],
  [
    'What does a nutrition value per 100 g describe?',
    [
      'A reference weight',
      'The whole pack always',
      'One spoon always',
      'The price',
    ],
    0,
    'Per-100 g values describe a reference weight, not necessarily a serving.',
  ],
  [
    'Which preparation uses steam?',
    ['Idli', 'Samosa', 'Papad roasting', 'Roti on a tawa'],
    0,
    'Idli cooks in steam.',
  ],
  [
    'Which ingredient is used in besan cheela?',
    ['Chickpea flour', 'Rice syrup', 'Coconut milk only', 'Fruit juice'],
    0,
    'Besan is chickpea flour.',
  ],
  [
    'A balanced plate can include which combination?',
    ['Grain, protein food and vegetables', 'Only oil', 'Only water', 'No food'],
    0,
    'Grains, protein foods and vegetables bring variety to a plate.',
  ],
  [
    'Which statement about foods is fairest?',
    [
      'Portions and context matter',
      'One food is always bad',
      'Less food always wins',
      'Meals must be perfect',
    ],
    0,
    'Foods fit differently into different meals. No meal needs to be perfect.',
  ],
];

export async function seedWorld(prisma: PrismaClient): Promise<void> {
  for (const [
    code,
    nameEn,
    vegetableColors,
    energyKcal,
    proteinG,
    carbsG,
    fatG,
  ] of [
    ['cucumber', 'Cucumber (raw)', ['green'], 15, 0.7, 3.6, 0.1],
    ['tomato', 'Tomato (raw)', ['red'], 18, 0.9, 3.9, 0.2],
    ['yellow-capsicum', 'Yellow capsicum (raw)', ['yellow'], 27, 1, 6, 0.2],
  ] as [string, string, string[], number, number, number, number][]) {
    const existing = await prisma.food.findUnique({
      where: {
        source_sourceRef: { source: 'CUSTOM', sourceRef: `world:${code}` },
      },
    });
    if (existing && existing.dataStatus !== 'ESTIMATED') continue;
    const data = {
      nameEn,
      vegetableColors,
      isVegetarian: true,
      isVegan: true,
      isJain: true,
      isVerified: false,
      isIndian: true,
    };
    const food = await prisma.food.upsert({
      where: {
        source_sourceRef: { source: 'CUSTOM', sourceRef: `world:${code}` },
      },
      create: { ...data, source: 'CUSTOM', sourceRef: `world:${code}` },
      update: data,
    });
    await prisma.foodNutrient.upsert({
      where: { foodId: food.id },
      create: { foodId: food.id, energyKcal, proteinG, carbsG, fatG },
      update: { energyKcal, proteinG, carbsG, fatG },
    });
    for (const unit of [
      { name: 'katori', gramsPerUnit: 100, isDefault: true },
      { name: 'g', gramsPerUnit: 1, isDefault: false },
    ])
      await prisma.servingUnit.upsert({
        where: { foodId_name: { foodId: food.id, name: unit.name } },
        create: { foodId: food.id, ...unit },
        update: unit,
      });
  }
  for (const [code, name, slot, price, color] of SHOP)
    await prisma.buddyShopItem.upsert({
      where: { code },
      create: { code, name, slot, price, color },
      update: { name, slot, price, color },
    });
  const diets = ['VEGETARIAN', 'EGGETARIAN', 'NON_VEGETARIAN', 'JAIN', 'VEGAN'];
  for (const [code, titleEn, metric, target] of QUESTS)
    await prisma.quest.upsert({
      where: { code },
      create: {
        code,
        type: 'DAILY',
        titleEn,
        metric,
        target,
        xpReward: 20,
        coinReward: 20,
        dietTypes: diets,
      },
      update: {
        titleEn,
        metric,
        target,
        xpReward: 20,
        coinReward: 20,
        dietTypes: diets,
      },
    });
  for (let index = 0; index < FACTS.length; index++) {
    const [place, fact] = FACTS[index];
    const code = `postcard-${index + 1}`;
    const recipe =
      index % 5 === 0
        ? {
            name: 'Rajma rice bowl',
            servings: 2,
            ingredients: [
              { slug: 'rajma', quantity: 1, unitName: 'katori' },
              { slug: 'steamed-rice', quantity: 1, unitName: 'katori' },
            ],
          }
        : undefined;
    await prisma.buddyPostcard.upsert({
      where: { code },
      create: { code, place, fact, needsReview: true, recipe },
      update: { place, fact, needsReview: true, recipe },
    });
  }
  for (let ordinal = 0; ordinal < PUZZLES.length; ordinal++) {
    const [question, choices, correct, explanation] = PUZZLES[ordinal];
    // Rotate option positions; puzzle content is shared by everyone on the same local date.
    const rotation = ordinal % 4;
    const shifted = [...choices.slice(rotation), ...choices.slice(0, rotation)];
    const answer = (correct - rotation + 4) % 4;
    const code = `puzzle-${ordinal + 1}`;
    await prisma.dailyPuzzle.upsert({
      where: { code },
      create: {
        code,
        ordinal,
        question,
        choices: shifted,
        answer,
        explanation,
      },
      update: { question, choices: shifted, answer, explanation },
    });
  }
  for (const [code, title, description] of [
    [
      'grain-variety',
      'Roti and rice',
      'Try different grains across your meals. Both can fit in a balanced plate.',
    ],
    [
      'pulse-pair',
      'A pulse partner',
      'Dal, chana and rajma bring variety to grain-based meals.',
    ],
    [
      'cooking-styles',
      'Cooking styles',
      'Steaming, roasting and frying change a dish. Portions and context matter.',
    ],
    [
      'colourful-plate',
      'A colourful plate',
      'Try different colours of vegetables in a meal.',
    ],
    [
      'portion-guide',
      'Your own katori',
      'A familiar bowl can help you compare portions. Its size still matters.',
    ],
    [
      'family-recipes',
      'Family recipes',
      'The same dish may use different ingredients in different homes.',
    ],
  ])
    await prisma.swapCard.upsert({
      where: { code },
      create: { code, title, description },
      update: { title, description },
    });
  for (const [slug, vegetableColors] of [
    ['bhindi-sabzi', ['green']],
    ['palak-paneer', ['green']],
    ['aloo-sabzi', ['yellow']],
    ['sambar', ['orange', 'green']],
    ['cucumber-tomato-salad', ['red', 'green']],
  ] as [string, string[]][])
    await prisma.food.updateMany({
      where: { source: 'IFCT', sourceRef: `placeholder:${slug}` },
      data: { vegetableColors },
    });
  for (const quest of TEAM_QUEST_TEMPLATES)
    await prisma.teamQuestTemplate.upsert({
      where: { code: quest.code },
      create: quest,
      update: {
        title: quest.title,
        metric: quest.metric,
        targetDays: quest.targetDays,
        rewardCoins: quest.rewardCoins,
        rewardXp: quest.rewardXp,
      },
    });
}
