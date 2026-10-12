import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import { FoodSource, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { config as loadEnv } from 'dotenv';
import { findRepoRootEnvPath } from '../src/common/repo-root-env';
import { PLACEHOLDER_NUTRITION_NOTE } from './seed-indian-foods';

const DIET_COLUMNS = [
  'is_vegetarian',
  'is_vegan',
  'is_jain',
  'contains_egg',
  'contains_meat',
] as const;

const RowSchema = z.object({
  food_id: z.string().trim().optional(),
  name: z.string().trim().min(1),
  name_hi: z.string().trim().optional(),
  name_mr: z.string().trim().optional(),
  aliases: z.string().optional(),
  energy_kcal: z.coerce.number().nonnegative(),
  protein_g: z.coerce.number().nonnegative(),
  carbohydrate_g: z.coerce.number().nonnegative(),
  fat_g: z.coerce.number().nonnegative(),
  fiber_g: z.union([z.literal(''), z.coerce.number().nonnegative()]).optional(),
  serving_unit: z.string().trim().optional(),
  grams_per_unit: z
    .union([z.literal(''), z.coerce.number().positive()])
    .optional(),
  is_vegetarian: z.string().optional(),
  is_vegan: z.string().optional(),
  is_jain: z.string().optional(),
  contains_egg: z.string().optional(),
  contains_meat: z.string().optional(),
});

type Row = z.infer<typeof RowSchema>;

function booleanColumn(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === 'true' || value === '1';
}

function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
}

export function parseIndianNutritionCsv(csv: string): Row[] {
  const rows = parse(csv, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as Record<string, string>[];
  return rows.map((row, index) => {
    try {
      return RowSchema.parse(row);
    } catch (error) {
      throw new Error(
        `Invalid Indian nutrition CSV row ${index + 2}: ${String(error)}`,
      );
    }
  });
}

export async function importIndianNutritionCsv(
  prisma: PrismaClient,
  csv: string,
): Promise<number> {
  const rows = parseIndianNutritionCsv(csv);
  for (const row of rows) {
    const slug = row.food_id?.trim() || slugify(row.name);
    const sourceRef = `indian-nutrient-databank:${slug}`;
    const existing = await prisma.food.findUnique({
      where: { source_sourceRef: { source: FoodSource.IFCT, sourceRef } },
    });
    if (existing && existing.dataStatus !== 'ESTIMATED') continue;
    const unitName = row.serving_unit?.trim() || 'g';
    const gramsPerUnit =
      row.grams_per_unit === '' || row.grams_per_unit === undefined
        ? 1
        : Number(row.grams_per_unit);
    const aliases =
      row.aliases
        ?.split(';')
        .map((alias) => alias.trim())
        .filter(Boolean) ?? [];
    const food = await prisma.food.upsert({
      where: { source_sourceRef: { source: FoodSource.IFCT, sourceRef } },
      create: {
        nameEn: row.name,
        nameHi: row.name_hi || null,
        nameMr: row.name_mr || null,
        aliases,
        source: FoodSource.IFCT,
        sourceRef,
        isVerified: false,
        isIndian: true,
        verificationNote: `Imported from local Indian nutrient dataset; ${PLACEHOLDER_NUTRITION_NOTE}`,
        isVegetarian: booleanColumn(row.is_vegetarian),
        isVegan: booleanColumn(row.is_vegan),
        isJain: booleanColumn(row.is_jain),
        containsEgg: booleanColumn(row.contains_egg),
        containsMeat: booleanColumn(row.contains_meat),
      },
      update: {
        nameEn: row.name,
        nameHi: row.name_hi || null,
        nameMr: row.name_mr || null,
        aliases,
        isVerified: false,
        isIndian: true,
        verificationNote: `Imported from local Indian nutrient dataset; ${PLACEHOLDER_NUTRITION_NOTE}`,
        isVegetarian: booleanColumn(row.is_vegetarian),
        isVegan: booleanColumn(row.is_vegan),
        isJain: booleanColumn(row.is_jain),
        containsEgg: booleanColumn(row.contains_egg),
        containsMeat: booleanColumn(row.contains_meat),
      },
    });
    await prisma.foodNutrient.upsert({
      where: { foodId: food.id },
      create: {
        foodId: food.id,
        energyKcal: row.energy_kcal,
        proteinG: row.protein_g,
        carbsG: row.carbohydrate_g,
        fatG: row.fat_g,
        fiberG:
          row.fiber_g === '' || row.fiber_g === undefined
            ? null
            : Number(row.fiber_g),
      },
      update: {
        energyKcal: row.energy_kcal,
        proteinG: row.protein_g,
        carbsG: row.carbohydrate_g,
        fatG: row.fat_g,
        fiberG:
          row.fiber_g === '' || row.fiber_g === undefined
            ? null
            : Number(row.fiber_g),
      },
    });
    await prisma.servingUnit.upsert({
      where: { foodId_name: { foodId: food.id, name: unitName } },
      create: {
        foodId: food.id,
        name: unitName,
        gramsPerUnit,
        isDefault: true,
      },
      update: { gramsPerUnit, isDefault: true },
    });
    if (unitName !== 'g') {
      await prisma.servingUnit.upsert({
        where: { foodId_name: { foodId: food.id, name: 'g' } },
        create: {
          foodId: food.id,
          name: 'g',
          gramsPerUnit: 1,
          isDefault: false,
        },
        update: { gramsPerUnit: 1, isDefault: false },
      });
    }
  }
  return rows.length;
}

async function main(): Promise<void> {
  const csvPath = process.argv[2];
  if (!csvPath) {
    throw new Error(
      'Usage: pnpm --dir apps/api exec tsx prisma/import-indian-nutrition.ts <local.csv>',
    );
  }
  loadEnv({ path: findRepoRootEnvPath(__dirname) });
  const prisma = new PrismaClient();
  try {
    const contents = await readFile(path.resolve(csvPath), 'utf8');
    const count = await importIndianNutritionCsv(prisma, contents);
    console.log(`Imported ${count} food rows from the local CSV.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
