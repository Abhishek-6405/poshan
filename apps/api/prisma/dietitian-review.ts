import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { stringify } from 'csv-stringify/sync';
import { parse } from 'csv-parse/sync';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { findRepoRootEnvPath } from '../src/common/repo-root-env';

export const DIETITIAN_REVIEW_HEADERS = [
  'food id',
  'name',
  'food group',
  'current kcal per 100 g',
  'current protein per 100 g',
  'current carbs per 100 g',
  'current fat per 100 g',
  'why it failed',
  'correct kcal',
  'correct protein',
  'correct carbs',
  'correct fat',
  'source (book/table and page)',
  'reviewer name',
  'date',
] as const;

const FAILED_ENERGY_STATUSES = new Set([
  'OUTSIDE_GROUP_RANGE',
  'CHANGE_OVER_40_PERCENT',
  'OUTSIDE_RANGE_AND_CHANGE',
  'NO_GROUP',
]);
const FAILED_MACRO_STATUSES = new Set([
  'FAT_ENERGY_OVER_LIMIT',
  'CARBS_BELOW_MINIMUM',
  'FAT_AND_CARBS_OUTSIDE_LIMITS',
]);
const FAILURE_NOTE = 'INDB value needs review';
const CALORIE_TOLERANCE_FRACTION = 0.2;
const CALORIE_TOLERANCE_ABSOLUTE = 25;

export type DietitianReviewInput = {
  rowNumber: number;
  foodId: unknown;
  correctKcal: unknown;
  correctProtein: unknown;
  correctCarbs: unknown;
  correctFat: unknown;
  source: unknown;
  reviewerName: unknown;
  date: unknown;
};

export type ValidDietitianReview = {
  rowNumber: number;
  foodId: string;
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  source: string;
  reviewerName: string;
  reviewDate: string;
};

export type SkippedReviewRow = {
  rowNumber: number;
  foodId: string;
  reason: string;
};

function cellText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function parseReviewNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseReviewDate(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime()))
    return value.toISOString().slice(0, 10);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim()))
    return null;
  const date = new Date(`${value.trim()}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value.trim()
    ? value.trim()
    : null;
}

export function validateDietitianReviewRows(rows: DietitianReviewInput[]) {
  const idCounts = new Map<string, number>();
  for (const row of rows) {
    const id = cellText(row.foodId);
    if (id) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }

  const accepted: ValidDietitianReview[] = [];
  const skipped: SkippedReviewRow[] = [];
  for (const row of rows) {
    const foodId = cellText(row.foodId);
    const reasons: string[] = [];
    if (!z.string().uuid().safeParse(foodId).success)
      reasons.push('food id must be a valid UUID');
    else if ((idCounts.get(foodId) ?? 0) > 1)
      reasons.push('duplicate food id in workbook');

    const energyKcal = parseReviewNumber(row.correctKcal);
    const proteinG = parseReviewNumber(row.correctProtein);
    const carbsG = parseReviewNumber(row.correctCarbs);
    const fatG = parseReviewNumber(row.correctFat);
    if (energyKcal === null || energyKcal <= 0)
      reasons.push('correct kcal must be a positive number');
    if (proteinG === null)
      reasons.push('correct protein is required and must be nonnegative');
    if (carbsG === null)
      reasons.push('correct carbs are required and must be nonnegative');
    if (fatG === null)
      reasons.push('correct fat is required and must be nonnegative');
    if (
      energyKcal !== null &&
      proteinG !== null &&
      carbsG !== null &&
      fatG !== null
    ) {
      const macroEnergy = proteinG * 4 + carbsG * 4 + fatG * 9;
      const tolerance = Math.max(
        CALORIE_TOLERANCE_ABSOLUTE,
        energyKcal * CALORIE_TOLERANCE_FRACTION,
      );
      if (Math.abs(macroEnergy - energyKcal) > tolerance)
        reasons.push('correct macros do not approximately match kcal');
    }

    const source = cellText(row.source);
    const reviewerName = cellText(row.reviewerName);
    const reviewDate = parseReviewDate(row.date);
    if (!source) reasons.push('source book/table and page is required');
    if (reviewerName.length < 2) reasons.push('reviewer name is required');
    if (!reviewDate)
      reasons.push('date must be a valid YYYY-MM-DD or Excel date');

    if (
      reasons.length > 0 ||
      energyKcal === null ||
      proteinG === null ||
      carbsG === null ||
      fatG === null ||
      !z.string().uuid().safeParse(foodId).success ||
      !reviewDate
    ) {
      skipped.push({
        rowNumber: row.rowNumber,
        foodId,
        reason: reasons.join('; '),
      });
      continue;
    }
    accepted.push({
      rowNumber: row.rowNumber,
      foodId,
      energyKcal,
      proteinG,
      carbsG,
      fatG,
      source,
      reviewerName,
      reviewDate,
    });
  }
  return { accepted, skipped };
}

export async function readDietitianReviewWorkbook(
  filename: string,
): Promise<DietitianReviewInput[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filename);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('Dietitian review workbook has no worksheet.');

  const headerRow = sheet.getRow(1);
  const headerIndex = new Map<string, number>();
  headerRow.eachCell((cell, column) => {
    const header = cellText(cell.value).toLowerCase();
    if (header) headerIndex.set(header, column);
  });
  const required = [
    'food id',
    'correct kcal',
    'correct protein',
    'correct carbs',
    'correct fat',
    'source (book/table and page)',
    'reviewer name',
    'date',
  ];
  const missingHeaders = required.filter((header) => !headerIndex.has(header));
  if (missingHeaders.length)
    throw new Error(
      `Workbook is missing columns: ${missingHeaders.join(', ')}`,
    );

  const rows: DietitianReviewInput[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const input: DietitianReviewInput = {
      rowNumber,
      foodId: row.getCell(headerIndex.get('food id')!).value,
      correctKcal: row.getCell(headerIndex.get('correct kcal')!).value,
      correctProtein: row.getCell(headerIndex.get('correct protein')!).value,
      correctCarbs: row.getCell(headerIndex.get('correct carbs')!).value,
      correctFat: row.getCell(headerIndex.get('correct fat')!).value,
      source: row.getCell(headerIndex.get('source (book/table and page)')!)
        .value,
      reviewerName: row.getCell(headerIndex.get('reviewer name')!).value,
      date: row.getCell(headerIndex.get('date')!).value,
    };
    if (
      [
        input.foodId,
        input.correctKcal,
        input.correctProtein,
        input.correctCarbs,
        input.correctFat,
        input.source,
        input.reviewerName,
        input.date,
      ].some((value) => value !== null && value !== undefined && value !== '')
    )
      rows.push(input);
  });
  return rows;
}

export async function createDietitianReviewWorkbook(
  prisma: PrismaClient,
  folder: string,
) {
  const reportPath = path.join(folder, 'review-report.csv');
  const reportRows = z.array(z.record(z.string(), z.string())).parse(
    parse(await readFile(reportPath, 'utf8'), {
      bom: true,
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }),
  );
  const flagged = reportRows.filter(
    (row) =>
      (row.decision === 'PLAUSIBILITY_REJECTED' ||
        row.decision === 'INDB_CATALOG_REJECTED') &&
      row.food_id &&
      (FAILED_ENERGY_STATUSES.has(row.plausibility_status) ||
        FAILED_MACRO_STATUSES.has(row.macro_status) ||
        row.anchor_status === 'OUTSIDE_ANCHOR_RANGE'),
  );
  const ids = [...new Set(flagged.map((row) => row.food_id))];
  const foods = await prisma.food.findMany({
    where: { id: { in: ids }, sourceName: 'INDB', dataStatus: 'ESTIMATED' },
    include: { nutrients: true },
  });
  const reportById = new Map<string, Record<string, string>>();
  flagged.forEach((row) => reportById.set(row.food_id, row));
  const priorities = [
    /\b(roti|chapati|phulka|paratha|parantha|samosa)\b/i,
    /\bpaneer\b/i,
    /\b(dal|dhal|lentil|rajma|chole|rice|pulao|biryani|khichdi|sabzi|curry)\b/i,
    /\b(snack|pakora|pakoda|bonda|bhaji|vada|cutlet|sweets?|halwa|kheer|kulfi|ladoo|ladoo|burfi|barfi|gulab jamun)\b/i,
  ];
  const entries = foods
    .flatMap((food) => {
      const reportRow = reportById.get(food.id);
      if (!reportRow) return [];
      const why = [
        reportRow.plausibility_status &&
        reportRow.plausibility_status !== 'PASS'
          ? reportRow.plausibility_status
          : '',
        reportRow.macro_status &&
        FAILED_MACRO_STATUSES.has(reportRow.macro_status)
          ? `${reportRow.macro_status}; fat ${reportRow.fat_energy_pct}% energy; carbs ${reportRow.candidate_carbsG} g (minimum ${reportRow.minimum_carbs_g} g)`
          : '',
        reportRow.anchor_status === 'OUTSIDE_ANCHOR_RANGE'
          ? `${reportRow.anchor_name} anchor ${reportRow.anchor_range_kcal} kcal; source ${reportRow.candidate_energyKcal} kcal`
          : '',
      ]
        .filter(Boolean)
        .join('; ');
      const priority = priorities.findIndex((pattern) =>
        pattern.test(food.nameEn),
      );
      return [
        {
          food,
          group: reportRow.food_group ?? '',
          why,
          priority: priority < 0 ? priorities.length : priority,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.priority - b.priority || a.food.nameEn.localeCompare(b.food.nameEn),
    )
    .slice(0, 150);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Dietitian review');
  sheet.addRow([...DIETITIAN_REVIEW_HEADERS]);
  for (const { food, group, why } of entries) {
    sheet.addRow([
      food.id,
      food.nameEn,
      group,
      food.nutrients?.energyKcal ?? null,
      food.nutrients?.proteinG ?? null,
      food.nutrients?.carbsG ?? null,
      food.nutrients?.fatG ?? null,
      why,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  }
  sheet.views = [{ state: 'frozen', xSplit: 2, ySplit: 1, topLeftCell: 'C2' }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: entries.length + 1, column: DIETITIAN_REVIEW_HEADERS.length },
  };
  const widths = [38, 46, 20, 18, 22, 20, 18, 64, 18, 20, 18, 18, 34, 24, 16];
  sheet.columns = widths.map((width) => ({ width }));
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF244B3C' },
  };
  header.alignment = { vertical: 'middle', wrapText: true };
  header.height = 34;
  for (const column of [4, 5, 6, 7, 9, 10, 11, 12])
    sheet.getColumn(column).numFmt = '0.0';
  sheet.getColumn(15).numFmt = 'yyyy-mm-dd';

  const outputPath = path.join(folder, 'dietitian-review.xlsx');
  await workbook.xlsx.writeFile(outputPath);
  return { outputPath, rowCount: entries.length };
}

export async function applyDietitianReviewRows(
  prisma: PrismaClient,
  rows: DietitianReviewInput[],
) {
  const { accepted, skipped } = validateDietitianReviewRows(rows);
  if (accepted.length === 0) return { applied: 0, skipped };
  const foods = await prisma.food.findMany({
    where: { id: { in: accepted.map((row) => row.foodId) } },
    select: {
      id: true,
      sourceName: true,
      sourceCode: true,
      dataStatus: true,
      reviewNote: true,
      verificationNote: true,
    },
  });
  const foodById = new Map(foods.map((food) => [food.id, food]));
  const ready: ValidDietitianReview[] = [];
  for (const row of accepted) {
    const food = foodById.get(row.foodId);
    if (!food) {
      skipped.push({
        rowNumber: row.rowNumber,
        foodId: row.foodId,
        reason: 'food id not found',
      });
    } else if (food.sourceName !== 'INDB' || !food.sourceCode) {
      skipped.push({
        rowNumber: row.rowNumber,
        foodId: row.foodId,
        reason: 'food is not an INDB record',
      });
    } else if (
      food.dataStatus === 'ESTIMATED' &&
      food.reviewNote !== FAILURE_NOTE
    ) {
      skipped.push({
        rowNumber: row.rowNumber,
        foodId: row.foodId,
        reason: 'food is not currently flagged for INDB review',
      });
    } else if (
      food.dataStatus === 'EXPERT_VERIFIED' &&
      !food.verificationNote?.startsWith('Dietitian review:')
    ) {
      skipped.push({
        rowNumber: row.rowNumber,
        foodId: row.foodId,
        reason: 'food was verified outside this review workflow',
      });
    } else if (
      food.dataStatus !== 'ESTIMATED' &&
      food.dataStatus !== 'EXPERT_VERIFIED'
    ) {
      skipped.push({
        rowNumber: row.rowNumber,
        foodId: row.foodId,
        reason: 'food status is not eligible for review',
      });
    } else {
      ready.push(row);
    }
  }

  await prisma.$transaction(
    async (tx) => {
      for (const row of ready) {
        await tx.food.update({
          where: { id: row.foodId },
          data: {
            dataStatus: 'EXPERT_VERIFIED',
            isVerified: true,
            reviewNote: null,
            verificationNote: `Dietitian review: ${row.source}; Reviewer: ${row.reviewerName}; Date: ${row.reviewDate}`,
          },
        });
        await tx.foodNutrient.upsert({
          where: { foodId: row.foodId },
          create: {
            foodId: row.foodId,
            energyKcal: row.energyKcal,
            proteinG: row.proteinG,
            carbsG: row.carbsG,
            fatG: row.fatG,
          },
          update: {
            energyKcal: row.energyKcal,
            proteinG: row.proteinG,
            carbsG: row.carbsG,
            fatG: row.fatG,
          },
        });
      }
    },
    { timeout: 120000 },
  );
  return { applied: ready.length, skipped };
}

async function main() {
  const envPath = findRepoRootEnvPath(__dirname);
  const folder = path.join(path.dirname(envPath), 'data', 'indb');
  await mkdir(folder, { recursive: true });
  loadEnv({ path: envPath, quiet: true });
  const prisma = new PrismaClient();
  try {
    if (process.argv.includes('--create-template')) {
      const result = await createDietitianReviewWorkbook(prisma, folder);
      console.log(
        `Created ${result.outputPath} with ${result.rowCount} flagged INDB foods.`,
      );
      return;
    }
    const workbookPath = path.join(folder, 'dietitian-review.xlsx');
    const rows = await readDietitianReviewWorkbook(workbookPath);
    const result = await applyDietitianReviewRows(prisma, rows);
    const skippedPath = path.join(folder, 'review-apply-skipped.csv');
    await writeFile(
      skippedPath,
      stringify(result.skipped, {
        header: true,
        columns: ['rowNumber', 'foodId', 'reason'],
        bom: true,
        escape_formulas: true,
      }),
      'utf8',
    );
    console.log(
      `Applied ${result.applied} dietitian reviews; skipped ${result.skipped.length}.`,
    );
    for (const row of result.skipped)
      console.log(
        `Skipped row ${row.rowNumber} (${row.foodId || 'missing id'}): ${row.reason}`,
      );
    console.log(`Skipped rows: data/indb/review-apply-skipped.csv.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : 'Dietitian review failed',
    );
    process.exitCode = 1;
  });
}
