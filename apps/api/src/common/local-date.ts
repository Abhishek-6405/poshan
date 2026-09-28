/** Postgres DATE columns come back as UTC-midnight Date objects; these convert to and from YYYY-MM-DD. */

export function toDbDate(localDate: string): Date {
  return new Date(`${localDate}T00:00:00.000Z`);
}

export function fromDbDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Grams per unit for a food; "g" always works even if the food has no stored grams unit. */
export function gramsPerUnitFor(
  units: { name: string; gramsPerUnit: number }[],
  unitName: string,
): number | null {
  const unit = units.find((u) => u.name === unitName);
  if (unit) return unit.gramsPerUnit;
  return unitName === 'g' ? 1 : null;
}
