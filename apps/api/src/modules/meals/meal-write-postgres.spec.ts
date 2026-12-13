import { randomUUID } from 'node:crypto';
import { addDays, localDateOf } from '@poshan/shared';
import { Prisma, type MealWriteOperation } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EngagementService } from '../engagement/engagement.service';
import { RecipesService } from '../recipes/recipes.service';
import { WorldService } from '../world/world.service';
import type { MealWriteInput } from './meal-write-request';
import { MealsService } from './meals.service';

const isolated = process.env.POSHAN_ISOLATED_POSTGRES === '1';

(isolated ? describe : describe.skip)('meal write receipts on isolated PostgreSQL', () => {
  let a: PrismaService;
  let b: PrismaService;
  let first: ReturnType<typeof service>;
  let second: ReturnType<typeof service>;
  const timezone = 'UTC';
  const zero = { receipts: 0, meals: 0, items: 0, xp: [], coins: [], quests: [] };
  jest.setTimeout(20000);

  function service(prisma: PrismaService) {
    const world = new WorldService(prisma);
    const engagement = new EngagementService(prisma, world);
    return {
      meals: new MealsService(prisma, new RecipesService(prisma), { parse: async () => [] }, engagement),
      engagement, world,
    };
  }

  beforeAll(async () => {
    const raw = process.env.POSHAN_ISOLATED_TEST_URL;
    const run = process.env.POSHAN_ISOLATED_TEST_RUN;
    const cluster = process.env.POSHAN_ISOLATED_TEST_CLUSTER;
    if (!raw || !run || !/^[a-f\d]{32}$/.test(run) || !cluster || !/^\d+$/.test(cluster))
      throw new Error('Missing disposable PostgreSQL attestation');
    let url: URL;
    try { url = new URL(raw); } catch { throw new Error('Invalid isolated connection configuration'); }
    if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' || url.port !== '55483' ||
        url.pathname !== '/poshan_f1322_verify' || url.username !== 'poshan_verify' ||
        !/^[a-f\d]{32}$/.test(url.password) || url.search || url.hash ||
        process.env.DATABASE_URL !== raw)
      throw new Error('Refusing an unexpected PostgreSQL endpoint');
    url.searchParams.set('connection_limit', '1');
    a = new PrismaService({ datasourceUrl: url.href });
    b = new PrismaService({ datasourceUrl: url.href });
    const identity = (client: PrismaService) => client.$queryRaw<{
      pid: number; db: string; role: string; cluster: string; marker: string;
    }[]>`SELECT pg_backend_pid() AS pid, current_database() AS db, session_user AS role,
        system_identifier::text AS cluster,
        shobj_description((SELECT oid FROM pg_database WHERE datname = current_database()), 'pg_database') AS marker
      FROM pg_control_system()`;
    const [[left], [right]] = await Promise.all([identity(a), identity(b)]);
    for (const connection of [left, right]) {
      expect(connection).toMatchObject({ db: 'poshan_f1322_verify', role: 'poshan_verify', cluster, marker: run });
    }
    expect(left.pid).not.toBe(right.pid);
    const migrations = await a.$queryRaw<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]>
      `SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY migration_name`;
    expect(migrations).toHaveLength(21);
    expect(migrations.every(row => row.finished_at && !row.rolled_back_at)).toBe(true);
    expect(migrations.at(-1)?.migration_name).toBe('20261211000000_meal_write_idempotency');
    const constraints = await a.$queryRaw<{ definition: string }[]>`
      SELECT pg_get_constraintdef(oid) AS definition
      FROM pg_constraint WHERE conrelid = '"MealWriteOperation"'::regclass`;
    expect(constraints.map(row => row.definition)).toEqual(expect.arrayContaining([
      'PRIMARY KEY ("userId", key)',
      expect.stringMatching(/FOREIGN KEY \("userId"\).*ON DELETE CASCADE/),
      expect.stringMatching(/FOREIGN KEY \("mealId"\).*ON DELETE SET NULL/),
    ]));
    const indices = await a.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes WHERE tablename = 'MealWriteOperation'`;
    expect(indices.some(row => /CREATE UNIQUE INDEX .*\("mealId"\)/.test(row.indexdef))).toBe(true);
    const [column] = await a.$queryRaw<{ is_nullable: string }[]>`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'MealWriteOperation' AND column_name = 'mealId'`;
    expect(column.is_nullable).toBe('YES');
    expect(await a.mealWriteOperation.count()).toBe(0);
    await a.quest.createMany({ data: ['MEALS', 'PROTEIN', 'WATER', 'MAIN_MEALS'].map(metric => ({
      code: `daily-f1322-${metric.toLowerCase()}`, type: 'DAILY', titleEn: metric, metric,
      target: 1000, dietTypes: ['NON_VEGETARIAN'],
    })) });
    first = service(a);
    second = service(b);
  });

  afterAll(async () => {
    await Promise.all([a?.$disconnect(), b?.$disconnect()]);
  });

  async function account() {
    return (await a.user.create({ data: {
      authProvider: 'EMAIL', email: `${randomUUID()}@example.invalid`,
      profile: { create: { timezone, dietType: 'NON_VEGETARIAN' } },
    } })).id;
  }

  function request(day = localDateOf(new Date(), timezone), energy = 120) {
    const input: MealWriteInput = { operation: 'CREATE', body: {
      loggedAt: `${day}T00:00:00.000Z`, mealType: 'LUNCH',
      items: [{ quickAdd: true, name: 'Synthetic meal', energyKcal: energy, proteinG: 5, carbsG: 10, fatG: 1 }],
    } };
    return { input, headers: { key: randomUUID(), intendedDay: day } };
  }

  async function state(id: string) {
    return {
      receipts: await a.mealWriteOperation.count({ where: { userId: id } }),
      meals: await a.mealLog.count({ where: { userId: id } }),
      items: await a.mealLogItem.count({ where: { mealLog: { userId: id } } }),
      xp: await a.xpEvent.findMany({ where: { userId: id }, select: { kind: true, xp: true } }),
      coins: await a.coinLedger.findMany({ where: { userId: id }, select: { reason: true, amount: true, xpEarned: true } }),
      quests: await a.userQuest.findMany({ where: { userId: id }, orderBy: { quest: { metric: 'asc' } },
        select: { quest: { select: { metric: true } }, progress: true, completedAt: true } }),
    };
  }

  async function expectEligible(id: string, receipts = 1, meals = 1) {
    const actual = await state(id);
    expect(actual).toMatchObject({
      receipts, meals, items: meals,
      xp: [{ kind: 'LOG_MEAL', xp: 10 }],
      coins: Array.from({ length: meals }, () => ({ reason: 'MEAL', amount: 10, xpEarned: 0 })),
    });
    expect(actual.quests).toHaveLength(3);
    expect(actual.quests.find(row => row.quest.metric === 'MEALS')?.progress).toBe(meals);
    expect(actual.quests.every(row => row.completedAt === null)).toBe(true);
  }

  async function race(id: string, conflicting: boolean) {
    const { input, headers } = request();
    const rival = conflicting ? request(headers.intendedDay, 240).input : input;
    let arrivals = 0;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const timeout = setTimeout(release, 5000);
    const intercept = (client: PrismaService) => {
      const delegate: {
        findUnique(args: Prisma.MealWriteOperationFindUniqueArgs): PromiseLike<MealWriteOperation | null>;
      } = client.mealWriteOperation;
      const lookup = delegate.findUnique.bind(delegate);
      return jest.spyOn(delegate, 'findUnique').mockImplementationOnce(async (...args) => {
        const existing = await lookup(...args);
        expect(existing).toBeNull();
        if (++arrivals === 2) release();
        await gate;
        expect(arrivals).toBe(2);
        return existing;
      });
    };
    const spies = [intercept(a), intercept(b)];
    try {
      const results = await Promise.allSettled([
        first.meals.writeKeyed(id, input, headers), second.meals.writeKeyed(id, rival, headers),
      ]);
      const successes = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      expect(successes.filter(value => value.status === 'created')).toHaveLength(1);
      if (conflicting) {
        expect(successes).toHaveLength(1);
        expect(results.find(value => value.status === 'rejected')).toMatchObject({
          reason: { status: 409, response: { code: 'MEAL_IDEMPOTENCY_CONFLICT' } },
        });
        expect([120, 240]).toContain((await a.mealLogItem.findFirstOrThrow({ where: { mealLog: { userId: id } } })).energyKcal);
      } else {
        expect(successes).toHaveLength(2);
        expect(successes[0].body.meal?.id).toBe(successes[1].body.meal?.id);
        expect(successes.find(value => value.status === 'replayed')?.body).not.toHaveProperty('rewards');
      }
      await expectEligible(id);
    } finally {
      clearTimeout(timeout);
      spies.forEach(spy => spy.mockRestore());
    }
  }

  it('arbitrates concurrent matching requests in five independent trials', async () => {
    for (let i = 0; i < 5; i++) await race(await account(), false);
  });

  it('arbitrates concurrent conflicting requests in five independent trials', async () => {
    for (let i = 0; i < 5; i++) await race(await account(), true);
  });

  it('allows identical meals with different operation keys', async () => {
    const id = await account();
    const { input, headers } = request();
    const original = await first.meals.writeKeyed(id, input, headers);
    const next = await first.meals.writeKeyed(id, input, { ...headers, key: randomUUID() });
    expect(original.body.meal?.id).not.toBe(next.body.meal?.id);
    await expectEligible(id, 2, 2);
  });

  it('scopes the same key independently across accounts', async () => {
    const left = await account();
    const right = await account();
    const { input, headers } = request();
    const [x, y] = await Promise.all([
      first.meals.writeKeyed(left, input, headers), second.meals.writeKeyed(right, input, headers),
    ]);
    expect([x.status, y.status]).toEqual(['created', 'created']);
    expect(x.body.meal?.id).not.toBe(y.body.meal?.id);
    await expectEligible(left);
    await expectEligible(right);
  });

  async function rollBack(id: string, submission: ReturnType<typeof request>) {
    // Fail receipt linkage after the transaction has inserted the meal and its items.
    await a.$executeRaw`ALTER TABLE "MealWriteOperation" ADD CONSTRAINT "f1322_reject_link"
      CHECK ("mealId" IS NULL) NOT VALID`;
    try {
      await expectCheckViolation(first.meals.writeKeyed(id, submission.input, submission.headers), 'f1322_reject_link');
      expect(await state(id)).toEqual(zero);
    } finally {
      await a.$executeRaw`ALTER TABLE "MealWriteOperation" DROP CONSTRAINT "f1322_reject_link"`;
    }
  }

  async function expectCheckViolation(result: Promise<unknown>, constraint: string) {
    const error = await result.then(
      () => { throw new Error('Expected PostgreSQL to reject the write'); },
      (failure: unknown) => failure,
    );
    // Prisma 6.16 reports these PostgreSQL CHECK failures as unknown request errors.
    expect(error).toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);
    if (!(error instanceof Prisma.PrismaClientUnknownRequestError)) return;
    expect(error.message.includes('code: "23514"')).toBe(true);
    expect(error.message.includes(constraint)).toBe(true);
  }

  it('rolls back the receipt, meal and items atomically on linkage failure', async () => {
    await rollBack(await account(), request());
  });

  it('accepts a same-key retry after rollback', async () => {
    const id = await account();
    const submission = request();
    await rollBack(id, submission);
    expect((await second.meals.writeKeyed(id, submission.input, submission.headers)).status).toBe('created');
    await expectEligible(id);
  });

  async function saved(id: string) {
    const { input, headers } = request();
    const result = await first.meals.writeKeyed(id, input, headers);
    expect(result.body.meal).not.toBeNull();
    return { mealId: result.body.meal!.id, replay: () => second.meals.writeKeyed(id, input, headers) };
  }

  it('replays a committed write whose initial response was discarded', async () => {
    const id = await account();
    const { input, headers } = request();
    await first.meals.writeKeyed(id, input, headers);
    const receipt = await b.mealWriteOperation.findUniqueOrThrow({ where: { userId_key: { userId: id, key: headers.key } } });
    const replay = await second.meals.writeKeyed(id, input, headers);
    expect(replay).toMatchObject({ status: 'replayed', body: { meal: { id: receipt.mealId } } });
    expect(replay.body).not.toHaveProperty('rewards');
    await expectEligible(id);
  });

  it('replays current nutrition after a meal edit', async () => {
    const id = await account();
    const { mealId, replay } = await saved(id);
    const item = await a.mealLogItem.findFirstOrThrow({ where: { mealLogId: mealId } });
    await first.meals.update(id, mealId, { items: [{ id: item.id, quantity: 2 }] });
    const before = await state(id);
    expect((await replay()).body.day.totals.energyKcal).toBe(240);
    expect(await state(id)).toEqual(before);
    await expectEligible(id);
  });

  it('replays soft-deleted meals without including them in the diary', async () => {
    const id = await account();
    const { mealId, replay } = await saved(id);
    await first.meals.remove(id, mealId);
    expect(await a.mealLog.findUniqueOrThrow({ where: { id: mealId } })).toMatchObject({ deletedAt: expect.any(Date) });
    expect(await replay()).toMatchObject({ status: 'replayed', body: { meal: null, day: { meals: [] } } });
    await expectEligible(id);
  });

  it('retains a null-reference tombstone after permanent deletion', async () => {
    const id = await account();
    const { mealId, replay } = await saved(id);
    const before = await state(id);
    await a.mealLog.delete({ where: { id: mealId } });
    expect((await a.mealWriteOperation.findFirstOrThrow({ where: { userId: id } })).mealId).toBeNull();
    expect(await replay()).toMatchObject({ status: 'replayed', body: { meal: null, day: { meals: [] } } });
    expect(await state(id)).toEqual({ ...before, meals: 0, items: 0 });
  });

  it('cascades account deletion to its receipt, meal, items and ledgers only', async () => {
    const id = await account();
    const other = await account();
    await saved(id);
    await saved(other);
    await a.user.delete({ where: { id } });
    expect(await state(id)).toEqual(zero);
    await expectEligible(other);
  });

  it('excludes historical writes and their replays from reward and quest activity', async () => {
    const id = await account();
    const day = addDays(localDateOf(new Date(), timezone), -1);
    const { input, headers } = request(day);
    const original = await first.meals.writeKeyed(id, input, headers);
    expect(original.body.meal?.isBackfilled).toBe(true);
    expect((await second.meals.writeKeyed(id, input, headers)).body.day.totals.energyKcal).toBe(120);
    expect(await state(id)).toEqual({ ...zero, receipts: 1, meals: 1, items: 1 });
  });

  it('does not repeat real engagement or World synchronization on replay', async () => {
    const id = await account();
    const engagement = jest.spyOn(first.engagement, 'recordActivity');
    const world = jest.spyOn(first.world, 'sync');
    try {
      const { input, headers } = request();
      await first.meals.writeKeyed(id, input, headers);
      const before = await state(id);
      const replay = await first.meals.writeKeyed(id, input, headers);
      expect(replay.body).not.toHaveProperty('rewards');
      expect(engagement).toHaveBeenCalledTimes(1);
      expect(world).toHaveBeenCalledTimes(1);
      expect(await state(id)).toEqual(before);
      await expectEligible(id);
    } finally {
      engagement.mockRestore();
      world.mockRestore();
    }
  });

  it('rejects unrelated uniqueness and foreign-key violations without falling back to a meal write', async () => {
    const id = await account();
    const { mealId } = await saved(id);
    const baseline = await state(id);
    const receipt = await a.mealWriteOperation.findFirstOrThrow({ where: { userId: id } });
    await expect(a.mealWriteOperation.create({ data: { ...receipt, key: randomUUID() } }))
      .rejects.toMatchObject({ code: 'P2002' });
    await expect(a.mealWriteOperation.create({ data: { ...receipt, key: randomUUID(), mealId: randomUUID() } }))
      .rejects.toMatchObject({ code: 'P2003' });
    await a.mealWriteOperation.createMany({ data: [1, 2].map(() => ({ ...receipt, key: randomUUID(), mealId: null })) });
    expect(await state(id)).toEqual({ ...baseline, receipts: 3 });
    const fresh = await account();
    await a.$executeRaw`ALTER TABLE "MealLogItem" ADD CONSTRAINT "f1322_reject_item" CHECK ("energyKcal" <> 120) NOT VALID`;
    try {
      const { input, headers } = request();
      await expectCheckViolation(first.meals.writeKeyed(fresh, input, headers), 'f1322_reject_item');
      expect(await state(fresh)).toEqual(zero);
    } finally {
      await a.$executeRaw`ALTER TABLE "MealLogItem" DROP CONSTRAINT "f1322_reject_item"`;
    }
  });

  it('retains legacy server-time and reward behavior without creating a receipt', async () => {
    const id = await account();
    const { input } = request();
    const before = Date.now();
    const result = await first.meals.create(id, { ...input.body, loggedAt: undefined });
    expect(Date.parse(result.meal!.loggedAt)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(result.meal!.loggedAt)).toBeLessThanOrEqual(Date.now());
    await expectEligible(id, 0);
  });
});
