import { useEffect, useMemo, useRef, useState } from 'react'
import {
  calculatePortionNutrition,
  sortPortionUnits,
  type FoodDetail,
  type MealType,
  type ServingUnit,
} from '@poshan/shared'
import { MealTypePicker } from '../../components/MealTypePicker.tsx'
import { currentMealType, useTimezone } from '../../lib/day.ts'
import { unitLabel } from '../../lib/labels.ts'
import { DietMismatchBadge, OpenFoodFactsCredit, UnverifiedBadge } from './FoodBits.tsx'
import { defaultQuantityFor } from './portion.ts'

/** Every food can be measured in grams, even if it was seeded without a "g" unit. */
function unitsWithGrams(units: ServingUnit[]): ServingUnit[] {
  if (units.some((u) => u.name === 'g')) return sortPortionUnits(units)
  return sortPortionUnits([...units, { id: 'g', name: 'g', gramsPerUnit: 1, isDefault: false }])
}

export type AddToLogInput = {
  food: FoodDetail
  quantity: number
  unitName: string
  mealType: MealType
}

export function FoodDetailSheet({
  food,
  gentleMode,
  onClose,
  onToggleFavorite,
  onAddToLog,
}: {
  food: FoodDetail
  gentleMode: boolean
  onClose: () => void
  onToggleFavorite: (food: FoodDetail) => Promise<void>
  onAddToLog: (input: AddToLogInput) => Promise<void>
}) {
  const timezone = useTimezone()
  const [mealType, setMealType] = useState<MealType>(() => currentMealType(timezone))
  const [logging, setLogging] = useState(false)
  const [logError, setLogError] = useState<string | null>(null)
  const units = useMemo(() => unitsWithGrams(food.servingUnits), [food.servingUnits])
  const initialUnit =
    units.find((u) => u.id === food.defaultUnit?.id) ?? units.find((u) => u.name === 'g') ?? units[0]
  const [unitId, setUnitId] = useState(initialUnit?.id ?? 'g')
  const [quantityText, setQuantityText] = useState(String(initialUnit ? defaultQuantityFor(initialUnit) : 100))
  const [savingFavorite, setSavingFavorite] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const unit = units.find((u) => u.id === unitId) ?? units[0]
  const quantity = Number(quantityText)
  const validQuantity = Number.isFinite(quantity) && quantity > 0
  const portion =
    food.nutrientsPer100g && unit && validQuantity
      ? calculatePortionNutrition(food.nutrientsPer100g, quantity, unit.gramsPerUnit)
      : null
  const step = unit && defaultQuantityFor(unit) === 100 ? 10 : 0.5

  function changeUnit(next: ServingUnit) {
    setUnitId(next.id)
    setQuantityText(String(defaultQuantityFor(next)))
  }

  function nudge(delta: number) {
    const current = validQuantity ? quantity : 0
    const next = Math.max(step, Math.round((current + delta) * 100) / 100)
    setQuantityText(String(next))
  }

  async function toggleFavorite() {
    setSavingFavorite(true)
    try {
      await onToggleFavorite(food)
    } finally {
      setSavingFavorite(false)
    }
  }

  async function addToLog() {
    if (!unit || !validQuantity) return
    setLogging(true)
    setLogError(null)
    try {
      await onAddToLog({ food, quantity, unitName: unit.name, mealType })
    } catch (err) {
      setLogError(err instanceof Error ? err.message : 'Could not log this food')
      setLogging(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-stone-900/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-sheet-title"
        className="poshan-fade-in max-h-[90svh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="food-sheet-title" className="text-2xl font-semibold text-stone-900">
              {food.nameEn}
            </h2>
            {food.brand ? <p className="text-sm text-stone-500">{food.brand}</p> : null}
            {food.nameHi || food.nameMr ? (
              <p className="text-sm text-stone-500">{[food.nameHi, food.nameMr].filter(Boolean).join(' · ')}</p>
            ) : null}
          </div>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={() => void toggleFavorite()}
              disabled={savingFavorite}
              aria-pressed={food.isFavorite}
              aria-label={food.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              className={`size-11 rounded-2xl text-2xl transition hover:bg-amber-50 ${food.isFavorite ? 'text-amber-500' : 'text-stone-300'}`}
            >
              ★
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="size-11 rounded-2xl text-xl text-stone-500 hover:bg-stone-100"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {!food.isVerified ? <UnverifiedBadge /> : null}
          {food.matchesDiet === false ? <DietMismatchBadge /> : null}
        </div>
        {!food.isVerified ? (
          <p className="mt-2 text-xs text-stone-500">
            These values are estimates and have not been checked yet.
          </p>
        ) : null}

        <div className="mt-5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => nudge(-step)}
            aria-label="Less"
            className="size-12 rounded-2xl bg-stone-100 text-xl font-semibold text-stone-800"
          >
            −
          </button>
          <label className="flex-1">
            <span className="sr-only">Quantity</span>
            <input
              className="min-h-12 w-full rounded-2xl border border-stone-200 px-4 text-center text-xl font-semibold text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
              type="number"
              inputMode="decimal"
              min="0"
              step={step}
              value={quantityText}
              onChange={(e) => setQuantityText(e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() => nudge(step)}
            aria-label="More"
            className="size-12 rounded-2xl bg-stone-100 text-xl font-semibold text-stone-800"
          >
            +
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Unit">
          {units.map((u) => (
            <button
              key={u.id}
              type="button"
              role="radio"
              aria-checked={u.id === unit?.id}
              onClick={() => changeUnit(u)}
              className={`min-h-11 rounded-2xl px-4 text-sm font-semibold ring-1 transition ${
                u.id === unit?.id ? 'bg-amber-500 text-white ring-amber-500' : 'bg-white text-stone-700 ring-stone-200'
              }`}
            >
              {unitLabel(u.name)}
            </button>
          ))}
        </div>

        <div className="mt-5 rounded-3xl bg-amber-50 p-4" aria-live="polite">
          {!portion ? (
            <p className="text-stone-600">
              {food.nutrientsPer100g ? 'Enter a quantity above zero.' : 'No nutrition data for this food yet.'}
            </p>
          ) : gentleMode ? (
            <p className="text-stone-700">
              About <strong>{portion.grams} g</strong>. Numbers are hidden in gentle mode.
            </p>
          ) : (
            <>
              <p className="text-sm text-stone-600">About {portion.grams} g</p>
              <p className="text-3xl font-semibold text-stone-900">{portion.display.energyKcal} kcal</p>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                <Macro label="Protein" value={portion.display.proteinG} tone="bg-emerald-100 text-emerald-900" />
                <Macro label="Carbs" value={portion.display.carbsG} tone="bg-yellow-100 text-yellow-900" />
                <Macro label="Fat" value={portion.display.fatG} tone="bg-orange-100 text-orange-900" />
              </dl>
            </>
          )}
        </div>

        <div className="mt-5">
          <MealTypePicker value={mealType} onChange={setMealType} />
        </div>
        <button
          type="button"
          onClick={() => void addToLog()}
          disabled={logging || !portion}
          className="mt-3 min-h-12 w-full rounded-2xl bg-amber-600 px-4 py-3 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
        >
          {logging ? 'Logging…' : 'Add to log'}
        </button>
        {logError ? (
          <p className="mt-2 text-sm text-red-700" role="alert">
            {logError}
          </p>
        ) : null}

        {food.source === 'OPEN_FOOD_FACTS' ? (
          <div className="mt-4">
            <OpenFoodFactsCredit barcode={food.barcode} />
          </div>
        ) : null}
      </div>
    </div>
  )
}

function Macro({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={`rounded-2xl p-2 ${tone}`}>
      <dt className="text-xs font-medium opacity-80">{label}</dt>
      <dd className="text-lg font-semibold">{value} g</dd>
    </div>
  )
}
