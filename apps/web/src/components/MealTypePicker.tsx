import { MEAL_TYPES, type MealType } from '@poshan/shared'
import { MEAL_TYPE_LABELS } from '../lib/day.ts'

export function MealTypePicker({
  value,
  onChange,
}: {
  value: MealType
  onChange: (value: MealType) => void
}) {
  return (
    <div className="grid grid-cols-4 gap-1 rounded-2xl bg-stone-100 p-1" role="radiogroup" aria-label="Meal">
      {MEAL_TYPES.map((type) => (
        <button
          key={type}
          type="button"
          role="radio"
          aria-checked={value === type}
          onClick={() => onChange(type)}
          className={`min-h-10 rounded-xl text-xs font-semibold transition sm:text-sm ${
            value === type ? 'bg-white text-amber-800 shadow-sm' : 'text-stone-600'
          }`}
        >
          {MEAL_TYPE_LABELS[type]}
        </button>
      ))}
    </div>
  )
}
