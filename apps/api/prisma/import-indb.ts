import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { stringify } from 'csv-stringify/sync';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { findRepoRootEnvPath } from '../src/common/repo-root-env';
import {
  INDB_NUTRIENT_KEYS,
  mapIndbRows,
  matchIndbFood,
  workbookRows,
  type IndbNutrients,
  type IndbRecord,
} from './indb-data';

const NullableNumber = z.number().nullable();
export const BaselineFoodSchema = z.object({
  id: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  nameMr: z.string().nullable(),
  aliases: z.array(z.string()),
  dataStatus: z.enum(['ESTIMATED', 'SOURCED', 'EXPERT_VERIFIED']),
  sourceName: z.string().nullable(),
  sourceCode: z.string().nullable(),
  nutrients: z
    .object({
      energyKcal: NullableNumber,
      proteinG: NullableNumber,
      carbsG: NullableNumber,
      fatG: NullableNumber,
      fiberG: NullableNumber,
      ironMg: NullableNumber,
      calciumMg: NullableNumber,
      vitaminB12Mcg: NullableNumber,
      vitaminDMcg: NullableNumber,
      sugarG: NullableNumber,
      sodiumMg: NullableNumber,
    })
    .nullable(),
});
export type BaselineFood = z.infer<typeof BaselineFoodSchema>;
type ReportRow = Record<string, string | number | null>;

export function nutritionChanges(
  old: IndbNutrients | null,
  next: IndbNutrients | null,
): { values: ReportRow; over20: boolean } {
  const values: ReportRow = {};
  let over20 = false;
  for (const key of INDB_NUTRIENT_KEYS) {
    const before = old?.[key] ?? null;
    const after = next?.[key] ?? null;
    const change =
      before !== null && after !== null && before !== 0
        ? ((after - before) / before) * 100
        : null;
    if (
      (change !== null && Math.abs(change) > 20) ||
      (before === 0 && after !== null && after !== 0)
    )
      over20 = true;
    values[`old_${key}`] = before;
    values[`candidate_${key}`] = after;
    values[`change_pct_${key}`] =
      change === null ? null : Math.round(change * 100) / 100;
    values[`change_note_${key}`] =
      before === null || after === null
        ? 'Missing value; no percentage'
        : before === 0 && after !== 0
          ? 'Zero baseline; percentage undefined'
          : '';
  }
  return { values, over20 };
}

export async function importIndb(
  prisma: PrismaClient,
  records: IndbRecord[],
  baseline: BaselineFood[] = [],
) {
  if (new Set(records.map((record) => record.code)).size !== records.length)
    throw new Error('Duplicate INDB source codes');
  const current = await prisma.food.findMany({
    where: { deletedAt: null },
    include: { nutrients: true, servingUnits: true },
    orderBy: { id: 'asc' },
  });
  const byCode = new Map(records.map((record) => [record.code, record]));
  const oldById = new Map(baseline.map((food) => [food.id, food]));
  const used = new Set(
    current
      .filter((food) => food.sourceName === 'INDB' && food.sourceCode)
      .map((food) => food.sourceCode as string),
  );
  const report: ReportRow[] = [];
  const updates: { id: string; record: IndbRecord }[] = [];
  for (const food of current.filter((food) => food.source !== 'INDB')) {
    const previous = oldById.get(food.id) ?? BaselineFoodSchema.parse(food);
    const sourced =
      food.sourceName === 'INDB' && food.sourceCode
        ? byCode.get(food.sourceCode)
        : undefined;
    const match = sourced
      ? {
          ...matchIndbFood(food, [sourced]),
          candidate: sourced,
          alternatives: sourced.code,
        }
      : matchIndbFood(food, records);
    const protectedFood =
      food.dataStatus === 'EXPERT_VERIFIED' ||
      (food.dataStatus === 'SOURCED' && food.sourceName !== 'INDB');
    const update = match.confident && match.candidate && !protectedFood;
    if (update && match.candidate) {
      used.add(match.candidate.code);
      updates.push({ id: food.id, record: match.candidate });
    }
    const changes = nutritionChanges(
      previous.nutrients,
      match.candidate?.nutrients ?? null,
    );
    report.push({
      food_id: food.id,
      existing_name: previous.nameEn,
      old_status: previous.dataStatus,
      candidate_code: match.candidate?.code ?? '',
      candidate_name: match.candidate?.name ?? '',
      candidate_primary_source: match.candidate?.primarySource ?? '',
      alternatives: match.alternatives,
      decision: protectedFood
        ? 'PROTECTED'
        : update
          ? 'SOURCED'
          : 'UNCHANGED_UNSURE',
      match_reason: protectedFood
        ? 'Expert verification or another sourced dataset preserved'
        : match.reason,
      flag_over_20_percent: changes.over20 ? 'YES' : 'NO',
      flag_unsure: !match.confident ? 'YES' : 'NO',
      source_review_note: match.candidate?.notes.join(' ') ?? '',
      ...changes.values,
    });
  }
  const imports = records.filter((record) => !used.has(record.code));
  const existingImports = new Set(
    current
      .filter((food) => food.source === 'INDB')
      .map((food) => food.sourceRef),
  );
  await prisma.$transaction(
    async (tx) => {
      for (const { id, record } of updates) {
        await tx.food.update({
          where: { id },
          data: {
            dataStatus: 'SOURCED',
            sourceName: 'INDB',
            sourceCode: record.code,
            isVerified: false,
            reviewNote: `${record.notes.join(' ')} Existing names, aliases and portion weights retained.`,
          },
        });
        await tx.foodNutrient.upsert({
          where: { foodId: id },
          create: { foodId: id, ...record.nutrients },
          update: record.nutrients,
        });
      }
      for (const record of records) {
        const sourceRef = `indb:${record.code}`;
        if (used.has(record.code) && !existingImports.has(sourceRef)) continue;
        const existing = current.find(
          (food) => food.source === 'INDB' && food.sourceRef === sourceRef,
        );
        if (existing?.dataStatus === 'EXPERT_VERIFIED') continue;
        const food = await tx.food.upsert({
          where: { source_sourceRef: { source: 'INDB', sourceRef } },
          create: {
            source: 'INDB',
            sourceRef,
            nameEn: record.name,
            aliases: record.aliases,
            isIndian: true,
            dataStatus: 'SOURCED',
            sourceName: 'INDB',
            sourceCode: record.code,
            reviewNote: record.notes.join(' '),
          },
          update: {
            dataStatus: 'SOURCED',
            sourceName: 'INDB',
            sourceCode: record.code,
            reviewNote: record.notes.join(' '),
          },
        });
        await tx.foodNutrient.upsert({
          where: { foodId: food.id },
          create: { foodId: food.id, ...record.nutrients },
          update: record.nutrients,
        });
        for (const unit of record.units) {
          await tx.servingUnit.upsert({
            where: { foodId_name: { foodId: food.id, name: unit.name } },
            create: { foodId: food.id, ...unit },
            update: {},
          });
        }
        report.push({
          food_id: food.id,
          existing_name: '',
          old_status: '',
          candidate_code: record.code,
          candidate_name: record.name,
          candidate_primary_source: record.primarySource,
          alternatives: '',
          decision: 'INDB_CATALOG',
          match_reason: 'Source-code identity; diet tags unknown',
          flag_over_20_percent: 'NO',
          flag_unsure: 'NO',
          source_review_note: record.notes.join(' '),
          ...nutritionChanges(null, record.nutrients).values,
        });
      }
    },
    { timeout: 120000 },
  );
  return {
    report,
    matchedExisting: updates.length,
    created: imports.filter(
      (record) => !existingImports.has(`indb:${record.code}`),
    ).length,
    unsureExisting: report.filter((row) => row.flag_unsure === 'YES').length,
    largeChanges: report.filter((row) => row.flag_over_20_percent === 'YES')
      .length,
  };
}

async function main() {
  const envPath = findRepoRootEnvPath(__dirname);
  const folder = path.join(path.dirname(envPath), 'data', 'indb');
  const [nutrients, names, servings] = await Promise.all([
    workbookRows(path.join(folder, 'INDB.xlsx')),
    workbookRows(path.join(folder, 'recipes_names.xlsx')),
    workbookRows(path.join(folder, 'recipes_servingsize.xlsx')),
  ]);
  const records = mapIndbRows(nutrients, names, servings);
  loadEnv({ path: envPath, quiet: true });
  const prisma = new PrismaClient();
  try {
    const baselinePath = path.join(folder, 'existing-food-baseline.json');
    const baselineSchema = z.object({
      version: z.literal(1),
      foods: z.array(BaselineFoodSchema),
    });
    let baseline: BaselineFood[] = [];
    try {
      baseline = baselineSchema.parse(
        JSON.parse(await readFile(baselinePath, 'utf8')),
      ).foods;
    } catch (error: unknown) {
      if (!(
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      ))
        throw error;
    }
    const current = await prisma.food.findMany({
      where: { deletedAt: null, source: { not: 'INDB' } },
      include: { nutrients: true },
    });
    const saved = new Set(baseline.map((food) => food.id));
    baseline.push(
      ...current
        .filter((food) => !saved.has(food.id))
        .map((food) => BaselineFoodSchema.parse(food)),
    );
    await mkdir(folder, { recursive: true });
    await writeFile(
      baselinePath,
      JSON.stringify({ version: 1, foods: baseline }, null, 2),
      'utf8',
    );
    const result = await importIndb(prisma, records, baseline);
    await writeFile(
      path.join(folder, 'review-report.csv'),
      stringify(result.report, {
        header: true,
        bom: true,
        escape_formulas: true,
      }),
      'utf8',
    );
    console.log(
      `Local INDB: ${records.length} nutrient records; ${names.length} recipes; ${records.length - names.length} raw foods.`,
    );
    console.log(
      `Existing foods sourced: ${result.matchedExisting}; new catalog entries: ${result.created}; unsure existing foods: ${result.unsureExisting}; >20% changes: ${result.largeChanges}.`,
    );
    console.log(
      'Report: data/indb/review-report.csv. No AI calls or meal snapshot updates.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : 'INDB import failed',
    );
    process.exitCode = 1;
  });
}
