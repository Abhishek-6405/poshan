/**
 * Fill fraction for a Thali macro bowl. Pure so node --test can run it.
 * consumed / target, capped at 1. Any positive amount shows at least a
 * small visible fill; zero shows none; a missing, zero or invalid target
 * shows an empty bowl (never NaN).
 */
export const THALI_MIN_FILL = 0.125;

export function thaliFill(
  consumed: number,
  target: number | null | undefined,
): number {
  if (
    typeof target !== "number" ||
    !Number.isFinite(target) ||
    target <= 0 ||
    !Number.isFinite(consumed) ||
    consumed <= 0
  )
    return 0;
  return Math.max(THALI_MIN_FILL, Math.min(1, consumed / target));
}
