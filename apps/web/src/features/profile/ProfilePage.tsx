import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  UpdateProfileRequestSchema,
  ageFromDateOfBirth,
  parseDateOfBirth,
  type ActivityLevel,
  type DietType,
  type GoalType,
  type Language,
  type MeResponse,
  type Sex,
} from '@poshan/shared'
import { api, loadMe, useAuthStore } from '../../lib/api.ts'
import {
  ACTIVITY_OPTIONS,
  DIET_OPTIONS,
  GOAL_OPTIONS,
  LANGUAGE_OPTIONS,
  MEDICAL_DISCLAIMER,
  SEX_OPTIONS,
  labelFor,
} from '../../lib/labels.ts'
import { TargetGrid } from '../onboarding/OnboardingPage.tsx'

export function ProfilePage() {
  const me = useAuthStore((s) => s.me)
  if (!me) return null
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col gap-4 px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight text-stone-900">Profile</h1>
        <Link
          to="/"
          className="min-h-11 rounded-2xl px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50"
        >
          ← Home
        </Link>
      </div>
      <SettingsCard me={me} />
      <GoalCard me={me} />
      <ProfileForm me={me} />
      <Card title="Please note">
        <p className="text-sm text-stone-600">{MEDICAL_DISCLAIMER}</p>
      </Card>
    </main>
  )
}

function SettingsCard({ me }: { me: MeResponse }) {
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save(body: { gentleMode?: boolean; language?: Language }) {
    setSaving(true)
    setError(null)
    try {
      await api.updateSettings(body)
      await loadMe()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings')
    } finally {
      setSaving(false)
    }
  }

  const gentle = me.settings.gentleMode
  return (
    <Card title="Settings">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-medium text-stone-900">Gentle mode</p>
          <p className="text-sm text-stone-500">Hide calorie numbers and focus on habits.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={gentle}
          aria-label="Gentle mode"
          disabled={saving}
          onClick={() => void save({ gentleMode: !gentle })}
          className={`relative h-8 w-14 shrink-0 rounded-full transition ${gentle ? 'bg-emerald-500' : 'bg-stone-300'}`}
        >
          <span
            className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${gentle ? 'left-7' : 'left-1'}`}
          />
        </button>
      </div>
      <SelectField<Language>
        label="Language"
        value={me.settings.language}
        options={LANGUAGE_OPTIONS}
        onChange={(v) => void save({ language: v })}
        disabled={saving}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Card>
  )
}

function GoalCard({ me }: { me: MeResponse }) {
  const [goalType, setGoalType] = useState<GoalType>(me.activeGoal?.type ?? 'MAINTENANCE')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const dob = me.profile?.dateOfBirth ?? null
  const age = dob && parseDateOfBirth(dob) ? ageFromDateOfBirth(dob) : null
  const options = GOAL_OPTIONS.map((o) => ({
    ...o,
    disabled: o.value === 'FAT_LOSS' && (age === null || age < 18),
  }))

  async function onSave() {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const result = await api.createGoal({ type: goalType })
      setMessage(result.plan.explanation)
      await loadMe()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update goal')
    } finally {
      setSaving(false)
    }
  }

  const target = me.currentTarget
  return (
    <Card title="Your goal">
      <p className="text-stone-700">
        Current goal:{' '}
        <strong>{me.activeGoal ? labelFor(GOAL_OPTIONS, me.activeGoal.type) : 'Not set'}</strong>
      </p>
      {target && !me.settings.gentleMode ? (
        <TargetGrid
          calories={target.caloriesKcal}
          protein={target.proteinG}
          carbs={target.carbsG}
          fat={target.fatG}
        />
      ) : null}
      <SelectField<GoalType> label="Change goal" value={goalType} options={options} onChange={setGoalType} />
      {age !== null && age < 18 ? (
        <p className="text-sm text-stone-500">Fat loss goals are available from age 18.</p>
      ) : null}
      <button
        type="button"
        onClick={() => void onSave()}
        disabled={saving || goalType === me.activeGoal?.type}
        className="min-h-12 rounded-2xl bg-amber-600 px-4 py-3 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-50"
      >
        {saving ? 'Updating…' : 'Update goal'}
      </button>
      {message && !me.settings.gentleMode ? <p className="text-sm text-emerald-800">{message}</p> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Card>
  )
}

function ProfileForm({ me }: { me: MeResponse }) {
  const p = me.profile
  const [displayName, setDisplayName] = useState(p?.displayName ?? '')
  const [dateOfBirth, setDateOfBirth] = useState(p?.dateOfBirth ?? '')
  const [sex, setSex] = useState<Sex | ''>(p?.sex ?? '')
  const [heightCm, setHeightCm] = useState(p?.heightCm?.toString() ?? '')
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | ''>(p?.activityLevel ?? '')
  const [dietType, setDietType] = useState<DietType | ''>(p?.dietType ?? '')
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setStatus(null)
    const parsed = UpdateProfileRequestSchema.safeParse({
      displayName,
      dateOfBirth: dateOfBirth || undefined,
      sex: sex || undefined,
      heightCm: heightCm ? Number(heightCm) : undefined,
      activityLevel: activityLevel || undefined,
      dietType: dietType || undefined,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please check your details')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await api.updateProfile(parsed.data)
      await loadMe()
      setStatus('Saved')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title="About you">
      <form className="flex flex-col gap-3" onSubmit={onSubmit}>
        <InputField label="Name" value={displayName} onChange={setDisplayName} />
        <InputField label="Date of birth" type="date" value={dateOfBirth} onChange={setDateOfBirth} />
        <SelectField<Sex> label="Sex" value={sex} options={SEX_OPTIONS} onChange={setSex} placeholder />
        <InputField label="Height (cm)" type="number" value={heightCm} onChange={setHeightCm} />
        <SelectField<ActivityLevel>
          label="Activity level"
          value={activityLevel}
          options={ACTIVITY_OPTIONS}
          onChange={setActivityLevel}
          placeholder
        />
        <SelectField<DietType> label="Diet" value={dietType} options={DIET_OPTIONS} onChange={setDietType} placeholder />
        <p className="text-xs text-stone-500">
          Changing these does not change this week&apos;s targets. Update your goal to recalculate.
        </p>
        <button
          type="submit"
          disabled={saving}
          className="min-h-12 rounded-2xl border border-stone-200 bg-white px-4 py-3 font-semibold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save details'}
        </button>
        {status ? <p className="text-sm text-emerald-800">{status}</p> : null}
        {error ? <ErrorText>{error}</ErrorText> : null}
      </form>
    </Card>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-3xl bg-white/85 p-6 shadow-sm ring-1 ring-amber-100">
      <h2 className="text-lg font-semibold text-stone-900">{title}</h2>
      {children}
    </section>
  )
}

function ErrorText({ children }: { children: ReactNode }) {
  return (
    <p className="text-sm text-red-700" role="alert">
      {children}
    </p>
  )
}

function InputField({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      <input
        className="min-h-11 rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  placeholder,
}: {
  label: string
  value: T | ''
  options: { value: T; label: string; disabled?: boolean }[]
  onChange: (value: T) => void
  disabled?: boolean
  placeholder?: boolean
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      <select
        className="min-h-11 rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {placeholder ? (
          <option value="" disabled>
            Choose…
          </option>
        ) : null}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}
