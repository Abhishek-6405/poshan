import { bestThaliScores, themeMatchesFood } from '@poshan/shared';
import { KhelService } from './khel.service';
import { PrismaService } from '../../prisma/prisma.service';
import { WorldService } from './world.service';

describe('Thali themes and saved personal bests', () => {
  it.each([
    ['Idli', 'SOUTH_INDIAN', true],
    ['Rajma', 'SOUTH_INDIAN', false],
    ['Dhokla', 'GUJARATI', true],
    ['Naan', 'PUNJABI', true],
    ['Misal', 'MAHARASHTRIAN', true],
    ['Sabudana khichdi', 'NAVRATRI', true],
    ['Onion potato', 'NAVRATRI', false],
    ['Chicken curry', 'NAVRATRI', false],
    ['Rice', 'NAVRATRI', false],
    ['Potato sandwich', 'NAVRATRI', false],
  ] as const)('selects %s for %s: %s', (name, theme, expected) => {
    expect(themeMatchesFood({ name }, theme)).toBe(expected);
  });

  it('uses the best completed score per theme without decreasing it', () => {
    expect(
      bestThaliScores([
        { score: 20, payload: { theme: 'PUNJABI' } },
        { score: 30, payload: { theme: 'PUNJABI' } },
        { score: 10, payload: { theme: 'PUNJABI' } },
        { score: 20, payload: { theme: 'GUJARATI' } },
        { score: 10, payload: {} },
      ]),
    ).toEqual({ PUNJABI: 30, GUJARATI: 20, CLASSIC: 10 });
  });

  it('ignores invalid saved metadata rather than inventing a theme', () => {
    expect(
      bestThaliScores([{ score: 30, payload: { theme: 'invalid' } }]),
    ).toEqual({});
  });
  it('reads only completed scores for the requesting user without writing rewards', async () => {
    const database = {
      $queryRaw: jest.fn().mockResolvedValue([{ theme: 'PUNJABI', score: 30 }]),
    };
    const service = new KhelService(
      database as unknown as PrismaService,
      {} as WorldService,
    );
    await expect(service.bestScores('owner-id')).resolves.toEqual({
      PUNJABI: 30,
    });
    const query = database.$queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      string,
    ];
    expect(query[1]).toBe('owner-id');
    expect(query[0].join(' ')).toContain('"completedAt" IS NOT NULL');
  });
});
