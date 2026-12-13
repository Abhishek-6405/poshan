import { BadRequestException } from '@nestjs/common';
import { LocalDateSchema, type CreateMealRequest, type LogAgainRequest } from '@poshan/shared';
import { createHash } from 'node:crypto';

export type MealWriteHeaders = { key: string; intendedDay?: string };
export type MealWriteInput =
  | { operation: 'CREATE'; body: CreateMealRequest }
  | { operation: 'LOG_AGAIN'; body: LogAgainRequest };

const CANONICAL_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function readHeader(rawHeaders: readonly string[], name: string) {
  let value: string | undefined;
  for (let i = 0; i < rawHeaders.length; i += 2) {
    if (rawHeaders[i].toLowerCase() !== name) continue;
    if (value !== undefined) throw new BadRequestException(`Repeated ${name} header`);
    value = rawHeaders[i + 1] ?? '';
  }
  return value;
}

export function parseMealWriteHeaders(
  rawHeaders: readonly string[],
  loggedAt: string | undefined,
): MealWriteHeaders | undefined {
  const key = readHeader(rawHeaders, 'idempotency-key');
  const intendedDay = readHeader(rawHeaders, 'idempotency-local-date');
  if (key === undefined) {
    if (intendedDay !== undefined)
      throw new BadRequestException('Idempotency-Local-Date requires Idempotency-Key');
    return undefined;
  }
  if (key.length !== 36 || !CANONICAL_UUID.test(key))
    throw new BadRequestException('Idempotency-Key must be a canonical lowercase UUID');
  if (intendedDay !== undefined && !LocalDateSchema.safeParse(intendedDay).success)
    throw new BadRequestException('Idempotency-Local-Date must be a valid calendar date');
  if (loggedAt === undefined || !Number.isFinite(Date.parse(loggedAt)))
    throw new BadRequestException('Keyed meal writes require an explicit loggedAt');
  return { key, intendedDay };
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const object: Record<string, unknown> = Object.fromEntries(Object.entries(value));
    const entries = Object.keys(object).sort().flatMap((key) =>
      object[key] === undefined ? [] : [`${JSON.stringify(key)}:${canonicalJson(object[key])}`],
    );
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Hash only the validated request and its stable client-supplied date, never model data. */
export function hashMealWrite(input: MealWriteInput, intendedDay?: string): string {
  const { loggedAt, ...body } = input.body;
  const canonical = canonicalJson({
    operation: input.operation,
    body: { ...body, loggedAt: loggedAt === undefined ? undefined : new Date(loggedAt).toISOString() },
    intendedDay,
  });
  return `v1:${createHash('sha256').update(canonical, 'utf8').digest('hex')}`;
}
