import { useState } from 'react';
import {
  calculatePortionNutrition,
  sortPortionUnits,
  type DaySummary,
  type MealType,
  type ParsedMealSuggestion,
} from '@poshan/shared';
import { MealTypePicker } from '../../components/MealTypePicker.tsx';
import { api } from '../../lib/api.ts';
import { currentMealType, useTimezone } from '../../lib/day.ts';
import { unitLabel } from '../../lib/labels.ts';
import { cheer } from '../../lib/toast.ts';
import { announceRewards } from '../../lib/rewards.ts';

type Row = {
  key: string;
  suggestion: ParsedMealSuggestion;
  include: boolean;
  quantityText: string;
  unitName: string;
};

function unitOptions(s: ParsedMealSuggestion) {
  const units = s.food?.servingUnits ?? [];
  return sortPortionUnits(
    units.some((u) => u.name === 'g')
      ? units
      : [...units, { id: 'g', name: 'g', gramsPerUnit: 1, isDefault: false }],
  );
}

/** Type what you ate, check the matches, then log them. Nothing is saved until you confirm. */
export function TextLogBox({
  onLogged,
}: {
  onLogged: (day: DaySummary) => void;
}) {
  const timezone = useTimezone();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [mealType, setMealType] = useState<MealType>(() =>
    currentMealType(timezone),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function parse() {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { suggestions } = await api.parseMealText(text);
      setRows(
        suggestions.map((s, i) => ({
          key: `${i}-${s.query}`,
          suggestion: s,
          include: s.food !== null,
          quantityText: String(s.quantity),
          unitName: s.unitName ?? s.food?.defaultUnit?.name ?? 'g',
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that');
    } finally {
      setBusy(false);
    }
  }

  function update(key: string, patch: Partial<Row>) {
    setRows(
      (prev) =>
        prev?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? null,
    );
  }

  const chosen = (rows ?? []).filter(
    (r) => r.include && r.suggestion.food && Number(r.quantityText) > 0,
  );

  async function confirm() {
    if (chosen.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.createMeal({
        mealType,
        items: chosen.map((r) => ({
          foodId: r.suggestion.food!.id,
          quantity: Number(r.quantityText),
          unitName: r.unitName,
        })),
      });
      onLogged(res.day);
      setRows(null);
      setText('');
      announceRewards(
        res.rewards,
        `${cheer()} (${chosen.length} item${chosen.length > 1 ? 's' : ''})`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not log these items',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-white/85 p-5 shadow-sm ring-1 ring-amber-100">
      <label className="flex flex-col gap-1.5">
        <span className="font-semibold text-stone-900">Log by typing</span>
        <span className="text-sm text-stone-500">
          e.g. “2 roti, 1 katori dal” or “do roti aur ek katori dal”
        </span>
        <textarea
          className="min-h-20 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
        />
      </label>
      {rows === null ? (
        <button
          type="button"
          onClick={() => void parse()}
          disabled={busy || !text.trim()}
          className="min-h-12 rounded-2xl border border-stone-200 bg-white px-4 py-3 font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
        >
          {busy ? 'Reading…' : 'Find foods'}
        </button>
      ) : (
        <>
          <p className="text-sm font-medium text-stone-700">
            Check these before logging:
          </p>
          {rows.length === 0 ? (
            <p className="text-sm text-stone-600">
              We couldn’t find any foods in that. Try simpler words.
            </p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {rows.map((row) => {
              const food = row.suggestion.food;
              const unit = unitOptions(row.suggestion).find(
                (u) => u.name === row.unitName,
              );
              const quantity = Number(row.quantityText);
              const kcal =
                food?.nutrientsPer100g && unit && quantity > 0
                  ? calculatePortionNutrition(
                      food.nutrientsPer100g,
                      quantity,
                      unit.gramsPerUnit,
                    ).display.energyKcal
                  : null;
              return (
                <li
                  key={row.key}
                  className="rounded-2xl bg-stone-50 p-3 ring-1 ring-stone-200"
                >
                  {food ? (
                    <div className="flex flex-col gap-2">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-5 accent-amber-600"
                          checked={row.include}
                          onChange={(e) =>
                            update(row.key, { include: e.target.checked })
                          }
                        />
                        <span className="font-semibold text-stone-900">
                          {food.nameEn}
                        </span>
                        {!food.isVerified ? (
                          <span className="text-xs text-stone-500">
                            (unverified)
                          </span>
                        ) : null}
                        {kcal !== null ? (
                          <span className="ml-auto text-sm text-stone-700">
                            {kcal} kcal
                          </span>
                        ) : null}
                      </label>
                      <div className="flex gap-2">
                        <input
                          aria-label={`Quantity of ${food.nameEn}`}
                          className="min-h-11 w-24 rounded-xl border border-stone-200 bg-white px-3 text-center"
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.5"
                          value={row.quantityText}
                          onChange={(e) =>
                            update(row.key, { quantityText: e.target.value })
                          }
                        />
                        <select
                          aria-label={`Unit for ${food.nameEn}`}
                          className="min-h-11 flex-1 rounded-xl border border-stone-200 bg-white px-3"
                          value={row.unitName}
                          onChange={(e) =>
                            update(row.key, { unitName: e.target.value })
                          }
                        >
                          {unitOptions(row.suggestion).map((u) => (
                            <option key={u.name} value={u.name}>
                              {unitLabel(u.name)}
                            </option>
                          ))}
                        </select>
                      </div>
                      {!row.suggestion.unitMatched ? (
                        <p className="text-xs text-amber-800">
                          Please check the amount for “{row.suggestion.text}”.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-sm text-stone-600">
                      No match for “{row.suggestion.query}”. Try the food search
                      instead.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <MealTypePicker value={mealType} onChange={setMealType} />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setRows(null)}
              className="min-h-12 flex-1 rounded-2xl border border-stone-200 bg-white px-4 font-semibold text-stone-700"
            >
              Edit text
            </button>
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={busy || chosen.length === 0}
              className="min-h-12 flex-[2] rounded-2xl bg-amber-600 px-4 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
            >
              {busy
                ? 'Logging…'
                : `Log ${chosen.length} item${chosen.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </>
      )}
      {error ? (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
