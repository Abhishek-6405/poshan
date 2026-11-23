import assert from "node:assert/strict";
import test from "node:test";
import {
  currentWeekDates,
  goalLabelKey,
  nextWeeklyUpdate,
  weekTargetPills,
} from "./strategy-week.ts";

for (const [today, date, daysUntil] of [
  ["2026-11-23", "2026-11-30", 7],
  ["2026-11-29", "2026-11-30", 1],
  ["2026-11-25", "2026-11-30", 5],
  ["2026-11-30", "2026-12-07", 7],
  ["2026-12-31", "2027-01-04", 4],
]) {
  test(`next Monday from ${today}`, () => {
    assert.deepEqual(nextWeeklyUpdate(today, "Asia/Kolkata"), { date, daysUntil });
  });
}

test("an instant uses the profile date instead of the UTC date", () => {
  const instant = "2026-11-22T20:00:00Z";
  assert.deepEqual(nextWeeklyUpdate(instant, "Asia/Kolkata"), { date: "2026-11-30", daysUntil: 7 });
  assert.deepEqual(nextWeeklyUpdate(instant, "UTC"), { date: "2026-11-23", daysUntil: 1 });
});

test("week dates go from Monday to Sunday across a year boundary", () => {
  assert.deepEqual(currentWeekDates("2027-01-01"), [
    "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31",
    "2027-01-01", "2027-01-02", "2027-01-03",
  ]);
});

test("invalid dates are rejected instead of returning an invalid date or NaN", () => {
  assert.throws(() => currentWeekDates("2026-02-30"), RangeError);
  assert.throws(() => nextWeeklyUpdate("invalid", "UTC"), RangeError);
  assert.throws(() => nextWeeklyUpdate("2026-13-01T00:00:00Z", "UTC"), RangeError);
});

test("weekly targets repeat per day and an absent target produces no pills", () => {
  const dates = currentWeekDates("2026-11-25");
  const target = { caloriesKcal: 2100, proteinG: 105 };
  assert.deepEqual(weekTargetPills(target, dates), dates.map((date) => ({ date, ...target })));
  assert.deepEqual(weekTargetPills(null, dates), []);
});

test("goal text uses the existing labels", () => {
  assert.deepEqual(goalLabelKey, {
    FAT_LOSS: "Lose fat",
    MAINTENANCE: "Stay where I am",
    MUSCLE_GAIN: "Build muscle",
    RECOMPOSITION: "Recomposition",
  });
});
