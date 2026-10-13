import {
  mapIndbRows,
  mapServing,
  checkIndbDishAnchor,
  checkIndbEnergyPlausibility,
  checkIndbMacroPlausibility,
  classifyIndbFoodGroup,
  evaluateIndbFoodPlausibility,
  matchIndbFood,
  recipeNames,
  sourceNumber,
} from '../../../prisma/indb-data';
import {
  importIndb,
  nutritionChanges,
  type BaselineFood,
} from '../../../prisma/import-indb';
import {
  applyDietitianReviewRows,
  validateDietitianReviewRows,
  type DietitianReviewInput,
} from '../../../prisma/dietitian-review';
import type { PrismaClient } from '@prisma/client';
import { seedIndianPlaceholderFoods } from '../../../prisma/seed-indian-foods';
import { seedPlanning } from '../../../prisma/seed-planning';

const nutrientRow = {
  food_code: 'TEST001',
  food_name: 'Chapati/Roti',
  primarysource: 'test',
  energy_kcal: 200,
  protein_g: 6,
  carb_g: 35,
  fat_g: 3,
  fibre_g: 4,
  iron_mg: 2,
  calcium_mg: 10,
  vitd2_ug: 0.2,
  vitd3_ug: 0.3,
  servings_unit: 'chapati',
  unit_serving_energy_kcal: 72,
  unit_serving_protein_g: 2.16,
  unit_serving_carb_g: 12.6,
  unit_serving_fat_g: 1.08,
  unit_serving_fibre_g: 1.44,
};
const records = () =>
  mapIndbRows([nutrientRow], [{ recipe_code: 'TEST001' }], []);
const food = (nameEn: string, aliases: string[] = []) => ({
  nameEn,
  aliases,
  nameHi: null,
  nameMr: null,
});
const REVIEW_FOOD_ID = '6e8e7a4a-c4c5-4d68-8c52-7fef77e2c1d8';
const validReviewRow = (
  overrides: Partial<DietitianReviewInput> = {},
): DietitianReviewInput => ({
  rowNumber: 2,
  foodId: REVIEW_FOOD_ID,
  correctKcal: 250,
  correctProtein: 10,
  correctCarbs: 30,
  correctFat: 10,
  source: 'IFCT 2017, page 42',
  reviewerName: 'Dr Dietitian',
  date: '2026-10-13',
  ...overrides,
});

describe('Local INDB mapping', () => {
  it('accepts a complete, macros-consistent dietitian review row', () => {
    const result = validateDietitianReviewRows([validReviewRow()]);
    expect(result.accepted).toHaveLength(1);
    expect(result.accepted[0]).toMatchObject({
      foodId: REVIEW_FOOD_ID,
      energyKcal: 250,
      proteinG: 10,
      carbsG: 30,
      fatG: 10,
      source: 'IFCT 2017, page 42',
      reviewerName: 'Dr Dietitian',
      reviewDate: '2026-10-13',
    });
    expect(result.skipped).toHaveLength(0);
  });

  it('skips rows with missing macros, implausible calorie sums, missing provenance, or duplicate IDs', () => {
    const rows = [
      validReviewRow({ rowNumber: 2, correctProtein: '' }),
      validReviewRow({ rowNumber: 3, correctFat: 40 }),
      validReviewRow({ rowNumber: 4, source: '' }),
      validReviewRow({ rowNumber: 5, reviewerName: '' }),
      validReviewRow({ rowNumber: 6, date: 'not-a-date' }),
      validReviewRow({ rowNumber: 7 }),
      validReviewRow({ rowNumber: 8 }),
    ];
    const result = validateDietitianReviewRows(rows);
    expect(result.accepted).toHaveLength(0);
    expect(result.skipped).toHaveLength(rows.length);
    expect(result.skipped[0].reason).toContain('correct protein');
    expect(result.skipped[1].reason).toContain(
      'macros do not approximately match kcal',
    );
    expect(result.skipped[2].reason).toContain('source book/table and page');
    expect(result.skipped[3].reason).toContain('reviewer name');
    expect(result.skipped[4].reason).toContain('valid YYYY-MM-DD');
    expect(result.skipped[5].reason).toContain('duplicate food id');
  });

  it('applies only eligible INDB rows, records reviewer provenance, and is safe to rerun', async () => {
    const existing = {
      id: REVIEW_FOOD_ID,
      sourceName: 'INDB',
      sourceCode: 'ASC123',
      dataStatus: 'ESTIMATED',
      isVerified: false,
      reviewNote: 'INDB value needs review',
      verificationNote: null as string | null,
      nutrients: { energyKcal: 180, proteinG: 4, carbsG: 25, fatG: 6 },
    };
    const database = {
      food: {
        findMany: jest.fn(() => Promise.resolve([existing])),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          Object.assign(existing, data);
          return Promise.resolve(existing);
        }),
      },
      foodNutrient: {
        upsert: jest.fn(({ update }: { update: Record<string, unknown> }) => {
          Object.assign(existing.nutrients, update);
          return Promise.resolve(existing.nutrients);
        }),
      },
      mealLogItem: { update: jest.fn(), updateMany: jest.fn() },
      mealLog: { update: jest.fn(), updateMany: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    const input = [validReviewRow()];
    const first = await applyDietitianReviewRows(
      database as unknown as PrismaClient,
      input,
    );
    const second = await applyDietitianReviewRows(
      database as unknown as PrismaClient,
      input,
    );
    expect(first).toMatchObject({ applied: 1, skipped: [] });
    expect(second).toMatchObject({ applied: 1, skipped: [] });
    expect(existing.dataStatus).toBe('EXPERT_VERIFIED');
    expect(existing.isVerified).toBe(true);
    expect(existing.reviewNote).toBeNull();
    expect(existing.verificationNote).toContain('IFCT 2017, page 42');
    expect(existing.verificationNote).toContain('Dr Dietitian');
    expect(existing.nutrients).toMatchObject({
      energyKcal: 250,
      proteinG: 10,
      carbsG: 30,
      fatG: 10,
    });
    expect(database.mealLogItem.update).not.toHaveBeenCalled();
    expect(database.mealLogItem.updateMany).not.toHaveBeenCalled();
    expect(database.mealLog.update).not.toHaveBeenCalled();
    expect(database.mealLog.updateMany).not.toHaveBeenCalled();
  });

  it('skips non-INDB foods and expert-reviewed foods from other workflows', async () => {
    const input = [validReviewRow()];
    const database = {
      food: {
        findMany: jest.fn(() =>
          Promise.resolve([
            {
              id: REVIEW_FOOD_ID,
              sourceName: 'IFCT',
              sourceCode: 'IFCT001',
              dataStatus: 'ESTIMATED',
              reviewNote: 'INDB value needs review',
              verificationNote: null,
            },
          ]),
        ),
        update: jest.fn(),
      },
      foodNutrient: { upsert: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    const result = await applyDietitianReviewRows(
      database as unknown as PrismaClient,
      input,
    );
    expect(result.applied).toBe(0);
    expect(result.skipped[0].reason).toBe('food is not an INDB record');
    expect(database.food.update).not.toHaveBeenCalled();
    expect(database.foodNutrient.upsert).not.toHaveBeenCalled();
  });
  it('does not reseed sourced/expert values or refill missing source B12', async () => {
    const database = {
      food: {
        findUnique: jest.fn(() => Promise.resolve({ dataStatus: 'SOURCED' })),
        findMany: jest.fn(() =>
          Promise.resolve([
            { dataStatus: 'SOURCED', nutrients: { vitaminB12Mcg: null } },
          ]),
        ),
        upsert: jest.fn(),
        update: jest.fn(),
      },
      foodNutrient: { upsert: jest.fn(), update: jest.fn() },
      servingUnit: { upsert: jest.fn() },
      buddyShopItem: { upsert: jest.fn() },
    };
    await seedIndianPlaceholderFoods(database as unknown as PrismaClient);
    await seedPlanning(database as unknown as PrismaClient);
    expect(database.food.upsert).not.toHaveBeenCalled();
    expect(database.foodNutrient.update).not.toHaveBeenCalled();
    expect(database.servingUnit.upsert).not.toHaveBeenCalled();
    database.food.findUnique.mockResolvedValue({
      dataStatus: 'EXPERT_VERIFIED',
    });
    await seedIndianPlaceholderFoods(database as unknown as PrismaClient);
    expect(database.food.upsert).not.toHaveBeenCalled();
  });
  it('maps per-100 g grams/mg/ug and sums vitamin D without applying a serving factor', () => {
    expect(records()[0].nutrients).toMatchObject({
      energyKcal: 200,
      proteinG: 6,
      carbsG: 35,
      fatG: 3,
      fiberG: 4,
      ironMg: 2,
      calciumMg: 10,
      vitaminDMcg: 0.5,
      vitaminB12Mcg: null,
      sugarG: null,
    });
  });
  it('keeps missing cells null and explicitly reported zero intact', () => {
    for (const value of [
      undefined,
      null,
      '',
      ' ',
      'NA',
      '-',
      {},
      Number.NaN,
      -1,
    ])
      expect(sourceNumber(value)).toBeNull();
    expect(sourceNumber(0)).toBe(0);
    expect(sourceNumber('0')).toBe(0);
    expect(
      mapIndbRows(
        [{ ...nutrientRow, protein_g: null, vitd3_ug: null }],
        [],
        [],
      )[0].nutrients,
    ).toMatchObject({ proteinG: null, vitaminDMcg: null, vitaminB12Mcg: null });
  });
  it('derives household mass only from consistent independent nutrient ratios', () => {
    expect(records()[0].units).toContainEqual({
      name: 'chapati',
      gramsPerUnit: 36,
      isDefault: true,
    });
    expect(
      mapServing({ ...nutrientRow, unit_serving_protein_g: 20 }, undefined)
        .units,
    ).toEqual([{ name: 'g', gramsPerUnit: 1, isDefault: true }]);
    expect(
      mapServing({ ...nutrientRow, servings_unit: '' }, undefined).notes.join(
        ' ',
      ),
    ).toContain('Missing serving label');
  });
  it('preserves guessed warnings and refuses questionable mass or density', () => {
    expect(
      mapServing(nutrientRow, {
        servings_unit: 'small bowl',
        remarks_1: 'serving unit - guessed',
      }).notes,
    ).toContain('serving unit - guessed');
    expect(
      mapServing({ ...nutrientRow, servings_unit: 'ml' }, undefined).units[0]
        .name,
    ).toBe('g');
    expect(
      mapServing(
        {
          ...nutrientRow,
          unit_serving_energy_kcal: 720,
          unit_serving_protein_g: 21.6,
          unit_serving_carb_g: 126,
          unit_serving_fat_g: 10.8,
          unit_serving_fibre_g: 14.4,
        },
        undefined,
      ).units[0].name,
    ).toBe('g');
  });
  it('rejects duplicate codes and orphan metadata before any import', () => {
    expect(() => mapIndbRows([nutrientRow, nutrientRow], [], [])).toThrow(
      'duplicate',
    );
    expect(() =>
      mapIndbRows([nutrientRow], [{ recipe_code: 'OTHER' }], []),
    ).toThrow('no nutrient record');
  });
  it('matches unique names/aliases and never overwrites from fuzzy or tied candidates', () => {
    expect(matchIndbFood(food('Roti'), records()).confident).toBe(true);
    expect(
      matchIndbFood(food('My flatbread', ['chapati']), records()).confident,
    ).toBe(true);
    expect(matchIndbFood(food('Chapatii'), records()).confident).toBe(false);
    expect(
      matchIndbFood(food('Roti'), [
        ...records(),
        { ...records()[0], code: 'OTHER' },
      ]).confident,
    ).toBe(false);
    expect(
      matchIndbFood(food('Roti (raw)', ['roti']), records()).confident,
    ).toBe(false);
    expect(
      matchIndbFood(food('Banana'), [
        { ...records()[0], name: 'Banana milkshake', aliases: ['Banana'] },
      ]).confident,
    ).toBe(false);
    expect(
      matchIndbFood(food('Milk (whole)', ['milk']), [
        { ...records()[0], name: 'Hot milk tea', aliases: ['milk'] },
      ]).confident,
    ).toBe(false);
  });
  it('does not strip preparation qualifiers or lose prefixes in slash alternatives', () => {
    expect(recipeNames('Potato (boiled)')).not.toContain('Potato');
    expect(recipeNames('Paneer parantha/paratha')).toContain('Paneer paratha');
    expect(recipeNames('Paneer parantha/paratha')).not.toContain('paratha');
  });
  it('does not add a single-word ingredient fragment as a prepared-recipe alias', () => {
    const [milkshake] = mapIndbRows(
      [{ ...nutrientRow, food_name: 'Banana milkshake with ice cream' }],
      [
        {
          recipe_code: 'TEST001',
          recipe_name: 'Banana milkshake with ice cream',
          recipe_name_org: '(Banana) MILKSHAKE WITH ICE CREAM',
        },
      ],
      [],
    );
    expect(milkshake.aliases.map((alias) => alias.toLowerCase())).not.toContain(
      'banana',
    );
  });
  it('flags large changes and zero baselines without inventing missing percentages', () => {
    const old = { ...records()[0].nutrients, energyKcal: 0, vitaminB12Mcg: 2 };
    const changes = nutritionChanges(old, records()[0].nutrients);
    expect(changes.over20).toBe(true);
    expect(changes.values.change_pct_energyKcal).toBeNull();
    expect(changes.values.candidate_vitaminB12Mcg).toBeNull();
  });
  it('rejects the specified out-of-range per-100 g recipe calories and >40% changes', () => {
    for (const [name, kcal] of [
      ['Boiled egg', 45],
      ['Kulfi', 98],
      ['Rabri', 103],
      ['Rice kheer', 75],
      ['Palak paneer', 78],
      ['Onion pakora', 675],
      ['Bonda', 633],
      ['Plain dosa', 381],
    ] as const) {
      expect(checkIndbEnergyPlausibility(name, null, kcal)).toBe(
        'OUTSIDE_GROUP_RANGE',
      );
    }
    expect(checkIndbEnergyPlausibility('Roti', 100, 141)).toBe(
      'CHANGE_OVER_40_PERCENT',
    );
    expect(checkIndbEnergyPlausibility('Roti', 100, 140)).toBe('PASS');
    expect(
      checkIndbEnergyPlausibility('Moong bean dosa (Pesarattu)', 140, 140),
    ).toBe('OUTSIDE_GROUP_RANGE');
  });
  it('flags fried snacks with impossible fat energy and too few carbohydrates', () => {
    const samosa = checkIndbMacroPlausibility('fried snack', {
      energyKcal: 443,
      fatG: 42,
      carbsG: 13,
    });
    expect(samosa).toMatchObject({
      status: 'FAT_AND_CARBS_OUTSIDE_LIMITS',
      minimumCarbsG: 20,
    });
    expect(samosa.fatEnergyPct).toBeCloseTo((42 * 9 * 100) / 443, 2);
    expect(
      checkIndbMacroPlausibility('fried snack', {
        energyKcal: 350,
        fatG: 15,
        carbsG: 30,
      }).status,
    ).toBe('PASS');
  });
  it('flags only values outside the four named dish anchors', () => {
    const anchors = [
      ['Chapati/Roti', ['chapati'], 202, [240, 320]],
      ['Potato parantha/paratha', ['aloo paratha'], 205, [240, 320]],
      ['Paneer in butter sauce', ['paneer butter masala'], 145.6, [170, 260]],
      ['Vegetable samosa', ['samosa'], 443, [250, 330]],
    ] as const;
    for (const [name, aliases, kcal, range] of anchors) {
      expect(checkIndbDishAnchor(name, [...aliases], kcal)).toMatchObject({
        status: 'OUTSIDE_ANCHOR_RANGE',
        range,
      });
      expect(checkIndbDishAnchor(name, [...aliases], range[0])).toMatchObject({
        status: 'PASS',
        range,
      });
    }
    expect(
      checkIndbDishAnchor('Sweet split chickpea roti', [], 366).status,
    ).toBe('NO_ANCHOR');
  });
  it('rejects the source samosa using both macro sanity and its anchor without altering macros', () => {
    const nutrients = {
      energyKcal: 443,
      proteinG: 2.2,
      carbsG: 13.2,
      fatG: 42,
    };
    const result = evaluateIndbFoodPlausibility(
      'Vegetable samosa',
      ['samosa'],
      { ...records()[0].nutrients, ...nutrients },
      280,
    );
    expect(result).toMatchObject({
      status: 'CHANGE_OVER_40_PERCENT',
      failed: true,
      macroCheck: {
        status: 'FAT_AND_CARBS_OUTSIDE_LIMITS',
        minimumCarbsG: 20,
      },
      restorePreviousNutrients: false,
      anchorCheck: {
        status: 'OUTSIDE_ANCHOR_RANGE',
        anchor: 'samosa',
        range: [250, 330],
      },
    });
    expect(nutrients).toEqual({
      energyKcal: 443,
      proteinG: 2.2,
      carbsG: 13.2,
      fatG: 42,
    });
  });
  it('flags a Roti anchor failure without changing current nutrients on repeat imports', async () => {
    const rotiRecord = {
      ...records()[0],
      name: 'Roti',
      aliases: [],
      nutrients: { ...records()[0].nutrients, energyKcal: 202 },
    };
    const existing = {
      ...food('Roti'),
      id: 'sourced-roti',
      source: 'CUSTOM',
      sourceRef: 'placeholder:roti',
      dataStatus: 'SOURCED',
      sourceName: 'INDB',
      sourceCode: rotiRecord.code,
      reviewNote: 'Prior source note',
      ingredients: null,
      servingUnits: [],
      nutrients: { ...rotiRecord.nutrients },
    };
    const originalNutrients = { ...existing.nutrients };
    const baseline: BaselineFood[] = [
      {
        id: existing.id,
        nameEn: existing.nameEn,
        nameHi: null,
        nameMr: null,
        aliases: [],
        dataStatus: 'ESTIMATED',
        sourceName: null,
        sourceCode: null,
        nutrients: { ...originalNutrients, energyKcal: 400 },
      },
    ];
    const database = {
      food: {
        findMany: jest.fn(() => Promise.resolve([existing])),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          Object.assign(existing, data);
          return Promise.resolve(existing);
        }),
        upsert: jest.fn(),
      },
      foodNutrient: { upsert: jest.fn(), deleteMany: jest.fn() },
      servingUnit: { upsert: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    for (let run = 0; run < 2; run += 1) {
      const result = await importIndb(
        database as unknown as PrismaClient,
        [rotiRecord],
        baseline,
      );
      expect(existing.dataStatus).toBe('ESTIMATED');
      expect(existing.reviewNote).toBe('INDB value needs review');
      expect(existing.nutrients).toEqual(originalNutrients);
      expect(database.foodNutrient.upsert).not.toHaveBeenCalled();
      expect(
        result.report.find((row) => row.food_id === existing.id),
      ).toMatchObject({
        plausibility_status: 'CHANGE_OVER_40_PERCENT',
        macro_status: 'PASS',
        anchor_status: 'OUTSIDE_ANCHOR_RANGE',
      });
    }
  });
  it('flags a macro-only Onion pakora failure without changing current nutrients on rerun', async () => {
    const pakoraRecord = {
      ...records()[0],
      name: 'Onion pakora',
      aliases: ['onion pakora'],
      nutrients: {
        ...records()[0].nutrients,
        energyKcal: 300,
        carbsG: 10,
        fatG: 30,
      },
    };
    const existing = {
      ...food('Onion pakora', ['onion pakora']),
      id: 'sourced-pakora',
      source: 'CUSTOM',
      sourceRef: 'placeholder:onion-pakora',
      dataStatus: 'SOURCED',
      sourceName: 'INDB',
      sourceCode: pakoraRecord.code,
      reviewNote: 'Prior source note',
      ingredients: null,
      servingUnits: [],
      nutrients: { ...pakoraRecord.nutrients },
    };
    const originalNutrients = { ...existing.nutrients };
    const baseline: BaselineFood[] = [
      {
        id: existing.id,
        nameEn: existing.nameEn,
        nameHi: null,
        nameMr: null,
        aliases: existing.aliases,
        dataStatus: 'ESTIMATED',
        sourceName: null,
        sourceCode: null,
        nutrients: { ...originalNutrients, energyKcal: 260 },
      },
    ];
    const database = {
      food: {
        findMany: jest.fn(() => Promise.resolve([existing])),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          Object.assign(existing, data);
          return Promise.resolve(existing);
        }),
        upsert: jest.fn(),
      },
      foodNutrient: { upsert: jest.fn(), deleteMany: jest.fn() },
      servingUnit: { upsert: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    for (let run = 0; run < 2; run += 1) {
      const result = await importIndb(
        database as unknown as PrismaClient,
        [pakoraRecord],
        baseline,
      );
      expect(existing.dataStatus).toBe('ESTIMATED');
      expect(existing.reviewNote).toBe('INDB value needs review');
      expect(existing.nutrients).toEqual(originalNutrients);
      expect(database.foodNutrient.upsert).not.toHaveBeenCalled();
      expect(
        result.report.find((row) => row.food_id === existing.id),
      ).toMatchObject({
        plausibility_status: 'OUTSIDE_MACRO_LIMITS',
        macro_status: 'FAT_AND_CARBS_OUTSIDE_LIMITS',
        anchor_status: 'NO_ANCHOR',
      });
    }
  });
  it('assigns all requested food groups by dish name or available ingredients', () => {
    const cases = [
      ['Dal tadka', 'dal/curry'],
      ['Plain rice', 'rice dish'],
      ['Roti', 'roti/bread'],
      ['Onion pakora', 'fried snack'],
      ['Gulab jamun', 'sweet'],
      ['Masala chai', 'drink'],
      ['Curd', 'dairy'],
      ['Chicken curry', 'egg/meat'],
      ['Raw cucumber', 'raw veg/fruit'],
    ] as const;
    for (const [name, group] of cases)
      expect(classifyIndbFoodGroup(name)).toBe(group);
    expect(
      classifyIndbFoodGroup('Stewed legumes', [{ name: 'chickpeas' }]),
    ).toBe('dal/curry');
    expect(classifyIndbFoodGroup('Rava kesari', null, ['Kesari bath'])).toBe(
      'sweet',
    );
    expect(classifyIndbFoodGroup('Unidentified preparation')).toBeNull();
    expect(
      checkIndbEnergyPlausibility('Unidentified preparation', null, 100),
    ).toBe('NO_GROUP');
  });
  it('restores old nutrients and estimated status on plausibility failure, repeatably', async () => {
    const cases = [
      ['Boiled egg', 155, 45],
      ['Kulfi', 210, 98],
      ['Onion pakora', 300, 675],
      ['Plain dosa', 180, 381],
    ] as const;
    const current = cases.map(([name, energyKcal], index) => ({
      ...food(name),
      id: `food-${index}`,
      source: 'CUSTOM',
      sourceRef: `seed:${index}`,
      dataStatus: 'ESTIMATED',
      sourceName: null,
      sourceCode: null,
      reviewNote: null,
      nutrients: { ...records()[0].nutrients, energyKcal },
      servingUnits: [],
    }));
    const baseline: BaselineFood[] = current.map((row) => ({
      id: row.id,
      nameEn: row.nameEn,
      nameHi: null,
      nameMr: null,
      aliases: [],
      dataStatus: 'ESTIMATED',
      sourceName: null,
      sourceCode: null,
      nutrients: row.nutrients,
    }));
    const candidates = cases.map(([name, , energyKcal], index) => ({
      ...records()[0],
      code: `BAD${index}`,
      name,
      aliases: [],
      nutrients: { ...records()[0].nutrients, energyKcal },
    }));
    const database = {
      food: {
        findMany: jest.fn(() => Promise.resolve(current)),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: Record<string, unknown>;
          }) => {
            const row = current.find((value) => value.id === where.id)!;
            Object.assign(row, data);
            return Promise.resolve(row);
          },
        ),
        upsert: jest.fn(({ create }: { create: Record<string, unknown> }) =>
          Promise.resolve({ id: 'catalog', ...create }),
        ),
      },
      foodNutrient: {
        upsert: jest.fn(
          ({
            where,
            update,
          }: {
            where: { foodId: string };
            update: Record<string, unknown>;
          }) => {
            const row = current.find((value) => value.id === where.foodId)!;
            Object.assign(row.nutrients, update);
            return Promise.resolve(row.nutrients);
          },
        ),
        deleteMany: jest.fn(),
      },
      servingUnit: { upsert: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    for (let run = 0; run < 2; run += 1) {
      const result = await importIndb(
        database as unknown as PrismaClient,
        candidates,
        baseline,
      );
      expect(result.matchedExisting).toBe(0);
      expect(result.rejectedExisting).toBe(4);
      expect(
        result.report
          .filter((row) => row.existing_name)
          .every(
            (row) => row.plausibility_status === 'OUTSIDE_RANGE_AND_CHANGE',
          ),
      ).toBe(true);
      for (let index = 0; index < cases.length; index += 1) {
        expect(current[index].dataStatus).toBe('ESTIMATED');
        expect(current[index].reviewNote).toBe('INDB value needs review');
        expect(current[index].nutrients.energyKcal).toBe(cases[index][1]);
      }
    }
  });
  it('marks exact matches with no identifiable food group as estimates needing review', async () => {
    const existing = {
      ...food('Unidentified preparation'),
      id: 'no-group',
      source: 'CUSTOM',
      dataStatus: 'ESTIMATED',
      sourceName: null,
      sourceCode: null,
      reviewNote: null,
      nutrients: records()[0].nutrients,
      ingredients: null,
      servingUnits: [],
    };
    const record = {
      ...records()[0],
      name: 'Unidentified preparation',
      aliases: [],
    };
    const database = {
      food: {
        findMany: jest.fn(() => Promise.resolve([existing])),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          Object.assign(existing, data);
          return Promise.resolve(existing);
        }),
        upsert: jest.fn(),
      },
      foodNutrient: { upsert: jest.fn(), deleteMany: jest.fn() },
      servingUnit: { upsert: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    const result = await importIndb(database as unknown as PrismaClient, [
      record,
    ]);
    expect(existing.dataStatus).toBe('ESTIMATED');
    expect(existing.reviewNote).toBe('INDB value needs review');
    expect(
      result.report.find((row) => row.food_id === existing.id),
    ).toMatchObject({
      decision: 'PLAUSIBILITY_REJECTED',
      plausibility_status: 'NO_GROUP',
      food_group: '',
    });
    expect(result.failedByGroup['no group']).toBe(1);
  });
  it('keeps the four unsure name candidates unchanged and reports no exact match', async () => {
    const cases = [
      ['Kulcha', 'Kulfi', 280],
      ['Dal tadka', 'Arhar with spinach (Arhar dal aur palak)', 110],
      ['Farsan', 'Gujarati handvo', 450],
      ['Jowar bhakri', 'Jowar dosa', 180],
    ] as const;
    const current = cases.map(([name, , energyKcal], index) => ({
      ...food(name),
      id: `unsure-${index}`,
      source: 'CUSTOM',
      sourceRef: `seed:${index}`,
      dataStatus: 'ESTIMATED',
      sourceName: null,
      sourceCode: null,
      reviewNote: null,
      nutrients: { ...records()[0].nutrients, energyKcal },
      servingUnits: [],
    }));
    const candidates = cases.map(([, name], index) => ({
      ...records()[0],
      code: `UNSURE${index}`,
      name,
      aliases: [],
    }));
    const database = {
      food: {
        findMany: jest.fn(() => Promise.resolve(current)),
        update: jest.fn(),
        upsert: jest.fn(({ create }: { create: Record<string, unknown> }) =>
          Promise.resolve({ id: 'catalog', ...create }),
        ),
      },
      foodNutrient: { upsert: jest.fn(), deleteMany: jest.fn() },
      servingUnit: { upsert: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    const result = await importIndb(
      database as unknown as PrismaClient,
      candidates,
    );
    expect(database.food.update).not.toHaveBeenCalled();
    for (let index = 0; index < cases.length; index += 1) {
      const row = result.report.find(
        (value) => value.food_id === current[index].id,
      )!;
      expect(row.decision).toBe('UNCHANGED_UNSURE');
      expect(row.plausibility_status).toBe('NO_EXACT_MATCH');
      expect(current[index].dataStatus).toBe('ESTIMATED');
      expect(current[index].nutrients.energyKcal).toBe(cases[index][2]);
    }
  });
  it('imports twice without duplicate rows, preserves matched identities/units and never touches snapshots', async () => {
    const existing = {
      ...food('Roti'),
      id: 'existing',
      source: 'CUSTOM',
      sourceRef: 'placeholder:roti',
      dataStatus: 'ESTIMATED',
      sourceName: null,
      sourceCode: null,
      nutrients: { ...records()[0].nutrients, energyKcal: 300 },
      servingUnits: [{ name: 'piece', gramsPerUnit: 50 }],
    };
    const rows: Record<string, unknown>[] = [existing];
    const database = {
      food: {
        findMany: jest.fn(() => Promise.resolve(rows)),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve(Object.assign(existing, data)),
        ),
        upsert: jest.fn(({ create }: { create: Record<string, unknown> }) => {
          const found = rows.find((row) => row.sourceRef === create.sourceRef);
          if (found) return Promise.resolve(found);
          const row = {
            id: 'new',
            nameHi: null,
            nameMr: null,
            nutrients: null,
            servingUnits: [],
            ...create,
          };
          rows.push(row);
          return Promise.resolve(row);
        }),
      },
      foodNutrient: { upsert: jest.fn() },
      servingUnit: { upsert: jest.fn() },
      mealLogItem: { update: jest.fn(), updateMany: jest.fn() },
      mealLog: { update: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    const originalUnits = JSON.stringify(existing.servingUnits);
    const baseline = [{ ...existing, dataStatus: 'ESTIMATED' as const }];
    const input = [
      ...records(),
      { ...records()[0], code: 'TEST002', name: 'Unique dal', aliases: [] },
    ];
    const first = await importIndb(
      database as unknown as PrismaClient,
      input,
      baseline,
    );
    const second = await importIndb(
      database as unknown as PrismaClient,
      input,
      baseline,
    );
    expect(first.created).toBe(1);
    expect(second.created).toBe(0);
    expect(rows).toHaveLength(2);
    expect(existing.sourceRef).toBe('placeholder:roti');
    expect(JSON.stringify(existing.servingUnits)).toBe(originalUnits);
    expect(
      second.report.find((row) => row.food_id === 'existing')?.old_energyKcal,
    ).toBe(300);
    expect(database.mealLogItem.update).not.toHaveBeenCalled();
    expect(database.mealLogItem.updateMany).not.toHaveBeenCalled();
    expect(database.mealLog.update).not.toHaveBeenCalled();
    expect(database.food.update.mock.calls[0][0].data).not.toHaveProperty(
      'aliases',
    );
  });
  it('never replaces expert-verified rows or an unsure match', async () => {
    const current = [
      {
        ...food('Roti'),
        id: 'expert',
        source: 'CUSTOM',
        dataStatus: 'EXPERT_VERIFIED',
        sourceName: null,
        sourceCode: null,
        nutrients: records()[0].nutrients,
      },
      {
        ...food('Chapatii'),
        id: 'unsure',
        source: 'CUSTOM',
        dataStatus: 'ESTIMATED',
        sourceName: null,
        sourceCode: null,
        nutrients: records()[0].nutrients,
      },
    ];
    const database = {
      food: {
        findMany: jest.fn(() => Promise.resolve(current)),
        update: jest.fn(),
        upsert: jest.fn(() => Promise.resolve({ id: 'import' })),
      },
      foodNutrient: { upsert: jest.fn() },
      servingUnit: { upsert: jest.fn() },
      $transaction: jest.fn(
        async (work: (tx: unknown) => Promise<void>): Promise<void> =>
          work(database),
      ),
    };
    const result = await importIndb(
      database as unknown as PrismaClient,
      records(),
    );
    expect(database.food.update).not.toHaveBeenCalled();
    expect(
      result.report.find((row) => row.food_id === 'expert')?.decision,
    ).toBe('PROTECTED');
    expect(
      result.report.find((row) => row.food_id === 'unsure')?.flag_unsure,
    ).toBe('YES');
  });
});
