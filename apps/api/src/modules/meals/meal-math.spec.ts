import {
  addDays,
  defaultMealTypeFor,
  localDateOf,
  localHourOf,
  recipeNutrition,
  remainingForDay,
  roundSnapshotForDisplay,
  scaleSnapshot,
  snapshotForPortion,
  sumSnapshots,
} from '@poshan/shared';

const ROTI = { energyKcal: 297, proteinG: 9.5, carbsG: 51, fatG: 5.5 };
const DAL = { energyKcal: 110, proteinG: 6.5, carbsG: 14, fatG: 3.2 };

describe('Snapshot math', () => {
  it('snapshots 2 rotis (2 x 40 g) exactly', () => {
    const snap = snapshotForPortion(ROTI, 2, 40);
    expect(snap.grams).toBe(80);
    expect(snap.energyKcal).toBeCloseTo(237.6);
    expect(snap.proteinG).toBeCloseTo(7.6);
    expect(snap.carbsG).toBeCloseTo(40.8);
    expect(snap.fatG).toBeCloseTo(4.4);
  });

  it('rescales a saved snapshot when the quantity changes 2 -> 3', () => {
    const scaled = scaleSnapshot(snapshotForPortion(ROTI, 2, 40), 3 / 2);
    expect(scaled.grams).toBeCloseTo(120);
    expect(scaled.energyKcal).toBeCloseTo(356.4);
  });

  it('rounds only for display', () => {
    expect(roundSnapshotForDisplay(snapshotForPortion(ROTI, 2, 40))).toEqual({
      grams: 80,
      energyKcal: 238,
      proteinG: 7.6,
      carbsG: 41,
      fatG: 4.4,
    });
  });
});

describe('Totals and remaining', () => {
  const roti = snapshotForPortion(ROTI, 2, 40);
  const dal = snapshotForPortion(DAL, 1, 150);

  it('adds exact values before rounding', () => {
    const totals = sumSnapshots([roti, dal]);
    expect(totals.energyKcal).toBeCloseTo(237.6 + 165);
    expect(totals.proteinG).toBeCloseTo(7.6 + 9.75);
    expect(roundSnapshotForDisplay(totals).energyKcal).toBe(403);
  });

  it('remaining = target - eaten, negative when over', () => {
    const totals = sumSnapshots([roti, dal]);
    // eaten: 402.6 kcal, 17.35 g protein, 61.8 g carbs, 9.2 g fat
    expect(
      remainingForDay(
        { caloriesKcal: 1800, proteinG: 100, carbsG: 200, fatG: 60 },
        totals,
      ),
    ).toEqual({ caloriesKcal: 1397, proteinG: 83, carbsG: 138, fatG: 51 });
    expect(
      remainingForDay(
        { caloriesKcal: 300, proteinG: 10, carbsG: 40, fatG: 5 },
        totals,
      ).caloriesKcal,
    ).toBe(-103);
  });

  it('an empty day totals zero', () => {
    expect(sumSnapshots([])).toEqual({
      grams: 0,
      energyKcal: 0,
      proteinG: 0,
      carbsG: 0,
      fatG: 0,
    });
  });
});

describe('Timezone day grouping', () => {
  it('11:30 pm IST stays on the same day', () => {
    // 2026-09-28 23:30 IST = 18:00 UTC
    expect(
      localDateOf(new Date('2026-09-28T18:00:00.000Z'), 'Asia/Kolkata'),
    ).toBe('2026-09-28');
  });

  it('12:30 am IST belongs to the next day even though UTC is still the previous day', () => {
    // 2026-09-29 00:30 IST = 2026-09-28 19:00 UTC
    expect(
      localDateOf(new Date('2026-09-28T19:00:00.000Z'), 'Asia/Kolkata'),
    ).toBe('2026-09-29');
  });

  it('respects other timezones', () => {
    const instant = new Date('2026-09-28T02:00:00.000Z');
    expect(localDateOf(instant, 'America/New_York')).toBe('2026-09-27');
    expect(localDateOf(instant, 'Asia/Kolkata')).toBe('2026-09-28');
  });

  it('adds days across month ends', () => {
    expect(addDays('2026-09-30', 1)).toBe('2026-10-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('picks a default meal type from the local hour', () => {
    expect(
      localHourOf(new Date('2026-09-28T02:30:00.000Z'), 'Asia/Kolkata'),
    ).toBe(8);
    expect(defaultMealTypeFor(8)).toBe('BREAKFAST');
    expect(defaultMealTypeFor(13)).toBe('LUNCH');
    expect(defaultMealTypeFor(17)).toBe('SNACK');
    expect(defaultMealTypeFor(21)).toBe('DINNER');
    expect(defaultMealTypeFor(1)).toBe('SNACK');
  });
});

describe('Recipe per-serving nutrition', () => {
  it("divides the whole recipe by servings (Mom's rajma, 4 servings)", () => {
    const rajma = { energyKcal: 140, proteinG: 8.5, carbsG: 18, fatG: 3.5 };
    const ingredients = [
      snapshotForPortion(rajma, 600, 1),
      snapshotForPortion(
        { energyKcal: 900, proteinG: 0, carbsG: 0, fatG: 100 },
        2,
        5,
      ),
    ];
    const { total, perServing } = recipeNutrition(ingredients, 4);
    expect(total.energyKcal).toBeCloseTo(840 + 90);
    expect(perServing.energyKcal).toBeCloseTo(232.5);
    expect(perServing.grams).toBeCloseTo(152.5);
    expect(perServing.proteinG).toBeCloseTo(12.75);
  });

  it('logging 1.5 servings scales the per-serving values', () => {
    const { perServing } = recipeNutrition(
      [snapshotForPortion(DAL, 400, 1)],
      2,
    );
    expect(scaleSnapshot(perServing, 1.5).energyKcal).toBeCloseTo(330);
  });

  it('never divides by zero servings', () => {
    const { perServing } = recipeNutrition(
      [snapshotForPortion(DAL, 100, 1)],
      0,
    );
    expect(perServing.energyKcal).toBe(0);
  });
});
