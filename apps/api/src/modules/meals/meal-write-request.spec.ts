import { BadRequestException, ConflictException } from '@nestjs/common';
import { CreateMealRequestSchema, LogAgainRequestSchema } from '@poshan/shared';
import type { Request, Response } from 'express';
import { hashMealWrite, parseMealWriteHeaders } from './meal-write-request';
import { MealsController } from './meals.controller';
import type { MealsService } from './meals.service';

const key = '01234567-89ab-4def-8123-456789abcdef';
const stamp = '2026-12-11T08:00:00.000Z';
const mealId = '99999999-9999-4999-8999-999999999999';

describe('meal write headers', () => {
  it('accepts one canonical key and optional valid date with a frozen timestamp', () => {
    expect(parseMealWriteHeaders(['Idempotency-Key', key], stamp)).toEqual({ key });
    expect(parseMealWriteHeaders(
      ['idempotency-key', key, 'Idempotency-Local-Date', '2024-02-29'], stamp,
    )).toEqual({ key, intendedDay: '2024-02-29' });
  });

  it.each([
    ['Idempotency-Key', ''],
    ['Idempotency-Key', key.toUpperCase()],
    ['Idempotency-Key', key.replaceAll('-', '')],
    ['Idempotency-Key', 'bad-uuid'],
    ['Idempotency-Key', key, 'idempotency-key', key],
    ['Idempotency-Key', `${key}, ${key}`],
    ['Idempotency-Key', key, 'Idempotency-Local-Date', ''],
    ['Idempotency-Key', key, 'Idempotency-Local-Date', '2026-02-29'],
    ['Idempotency-Key', key, 'Idempotency-Local-Date', '2026-12-11, 2026-12-11'],
    ['Idempotency-Key', key, 'Idempotency-Local-Date', '2026-12-11', 'idempotency-local-date', '2026-12-11'],
    ['Idempotency-Local-Date', '2026-12-11'],
  ].map(headers => [headers]))('rejects invalid or duplicate headers (%p)', (headers) => {
    expect(() => parseMealWriteHeaders(headers, stamp)).toThrow(BadRequestException);
  });

  it('requires explicit loggedAt on keyed writes only', () => {
    expect(() => parseMealWriteHeaders(['Idempotency-Key', key], undefined)).toThrow(/loggedAt/);
    expect(() => parseMealWriteHeaders(['Idempotency-Key', key], 'invalid')).toThrow(/loggedAt/);
    expect(parseMealWriteHeaders([], undefined)).toBeUndefined();
  });
});

describe('v1 meal write hash', () => {
  const portion = { foodId: mealId, quantity: 2, unitName: 'piece' };
  const quick = { quickAdd: true, name: ' Snack ', energyKcal: 99 };
  function create(body: unknown, day?: string) {
    return hashMealWrite({ operation: 'CREATE', body: CreateMealRequestSchema.parse(body) }, day);
  }
  function copy(body: unknown) {
    return hashMealWrite({ operation: 'LOG_AGAIN', body: LogAgainRequestSchema.parse(body) });
  }
  const base = { mealType: 'SNACK', items: [portion, quick], loggedAt: stamp };

  it('normalizes property order, timestamp offsets, schema defaults and whitespace', () => {
    const equivalent = {
      loggedAt: '2026-12-11T13:30:00+05:30',
      mealType: 'SNACK',
      items: [
        { unitName: ' piece ', quantity: 2, foodId: mealId },
        { fatG: 0, carbsG: 0, proteinG: 0, energyKcal: 99, name: 'Snack', quickAdd: true },
      ],
    };
    expect(create(base)).toMatch(/^v1:[0-9a-f]{64}$/);
    expect(create(base)).toBe(create(equivalent));
  });

  it('distinguishes changed amounts, array order and intended day', () => {
    expect(create(base)).not.toBe(create({ ...base, items: [{ ...portion, quantity: 1 }, quick] }));
    expect(create(base)).not.toBe(create({ ...base, items: [quick, portion] }));
    expect(create(base, '2026-12-11')).not.toBe(create(base, '2026-12-10'));
    expect(create(base)).not.toBe(create(base, '2026-12-11'));
  });

  it('hashes the operation, source ID and meaningful omissions', () => {
    const source = { sourceMealLogId: mealId, loggedAt: stamp };
    expect(copy(source)).not.toBe(copy({ ...source, sourceMealLogId: key }));
    expect(copy(source)).not.toBe(copy({ ...source, mealType: 'SNACK' }));
    expect(copy(source)).not.toBe(copy({ sourceMealLogId: mealId }));
    const validated = LogAgainRequestSchema.parse(source);
    expect(hashMealWrite({ operation: 'LOG_AGAIN', body: validated })).not.toBe(
      hashMealWrite({ operation: 'CREATE', body: { ...validated, items: [], mealType: 'SNACK' } }),
    );
  });
});

describe('meal write acknowledgment', () => {
  const user = { userId: mealId };
  const create = CreateMealRequestSchema.parse({
    loggedAt: stamp, mealType: 'SNACK', items: [{ quickAdd: true, energyKcal: 20 }],
  });
  const copy = LogAgainRequestSchema.parse({ loggedAt: stamp, sourceMealLogId: mealId });

  function fixture(rawHeaders: string[]) {
    const service = { writeKeyed: jest.fn(), create: jest.fn(), logAgain: jest.fn() };
    const setHeader = jest.fn();
    return {
      service, setHeader,
      controller: new MealsController(service as unknown as MealsService),
      request: { rawHeaders } as Request,
      response: { setHeader } as unknown as Response,
    };
  }

  it('returns legacy results without acknowledging an unkeyed write', async () => {
    const f = fixture([]);
    const result = { meal: null };
    f.service.create.mockResolvedValue(result);
    f.service.logAgain.mockResolvedValue(result);
    expect(await f.controller.create(user, create, f.request, f.response)).toBe(result);
    expect(await f.controller.logAgain(user, copy, f.request, f.response)).toBe(result);
    expect(f.service.create).toHaveBeenCalledWith(mealId, create);
    expect(f.service.logAgain).toHaveBeenCalledWith(mealId, copy);
    expect(f.service.writeKeyed).not.toHaveBeenCalled();
    expect(f.setHeader).not.toHaveBeenCalled();
  });

  it('acknowledges created and replayed requests without changing the response body', async () => {
    const f = fixture(['Idempotency-Key', key, 'Idempotency-Local-Date', '2026-12-11']);
    const body = { meal: null, day: { date: '2026-12-11' } };
    f.service.writeKeyed.mockResolvedValueOnce({ status: 'created', body })
      .mockResolvedValueOnce({ status: 'replayed', body });
    expect(await f.controller.create(user, create, f.request, f.response)).toBe(body);
    expect(await f.controller.logAgain(user, copy, f.request, f.response)).toBe(body);
    expect(f.service.writeKeyed.mock.calls).toEqual([
      [mealId, { operation: 'CREATE', body: create }, { key, intendedDay: '2026-12-11' }],
      [mealId, { operation: 'LOG_AGAIN', body: copy }, { key, intendedDay: '2026-12-11' }],
    ]);
    expect(f.setHeader.mock.calls).toEqual([
      ['Idempotency-Status', 'created'], ['Idempotency-Status', 'replayed'],
    ]);
  });

  it('preserves a public conflict and sanitizes unexpected failures without acknowledging either', async () => {
    const f = fixture(['Idempotency-Key', key]);
    const conflict = new ConflictException({ code: 'MEAL_IDEMPOTENCY_CONFLICT' });
    f.service.writeKeyed.mockRejectedValueOnce(conflict)
      .mockRejectedValueOnce(new Error('Unexpected ORM argument text'));
    await expect(f.controller.create(user, create, f.request, f.response)).rejects.toBe(conflict);
    await expect(f.controller.create(user, create, f.request, f.response)).rejects.toMatchObject({
      status: 500, message: 'Meal write could not be confirmed. Try the same request again.',
    });
    expect(f.setHeader).not.toHaveBeenCalled();
  });
});
