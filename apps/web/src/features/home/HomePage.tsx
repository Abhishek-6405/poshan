import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { DaySummary } from '@poshan/shared'
import { Companion } from '../../components/Companion.tsx'
import { DayProgress } from '../../components/DayProgress.tsx'
import { api, useAuthStore } from '../../lib/api.ts'
import { todayIn, useTimezone } from '../../lib/day.ts'
import { HabitList, TargetGrid } from '../onboarding/OnboardingPage.tsx'

export function HomePage() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const clearSession = useAuthStore((s) => s.clearSession)

  async function onLogout() {
    try {
      await api.logout()
    } catch {
      // Still clear local session if the network call fails.
    }
    clearSession()
    navigate('/login', { replace: true })
  }

  const name = user?.displayName || user?.email || 'friend'
  const me = useAuthStore((s) => s.me)
  const gentle = me?.settings.gentleMode ?? user?.gentleMode ?? false
  const target = me?.currentTarget ?? null
  const timezone = useTimezone()
  const [day, setDay] = useState<DaySummary | null>(null)

  useEffect(() => {
    api
      .getDay(todayIn(timezone))
      .then(setDay)
      .catch(() => setDay(null))
  }, [timezone])

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col justify-center px-4 py-10">
      <div className="rounded-3xl bg-white/80 p-8 shadow-sm ring-1 ring-amber-100 backdrop-blur">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold tracking-wide text-amber-700 uppercase">
            Poshan
          </p>
          <Link
            to="/profile"
            className="min-h-11 rounded-2xl px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50"
          >
            Profile
          </Link>
        </div>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-stone-900">
          Hello, {name}
        </h1>
        <div className="mt-6">
          <Companion
            size={88}
            message={gentle ? 'Small habits add up. Here is what to focus on today.' : "Here are today's targets."}
          />
        </div>
        {gentle ? (
          <HabitList dietType={me?.profile?.dietType} />
        ) : day ? (
          <div className="mt-4">
            <DayProgress totals={day.totals} targets={day.targets} remaining={day.remaining} />
          </div>
        ) : target ? (
          <TargetGrid
            calories={target.caloriesKcal}
            protein={target.proteinG}
            carbs={target.carbsG}
            fat={target.fatG}
          />
        ) : (
          <p className="mt-4 text-stone-600">Your targets will show here once your goal is set.</p>
        )}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Link
            to="/today"
            className="flex min-h-12 items-center justify-center rounded-2xl bg-amber-600 px-4 py-3 font-semibold text-white transition hover:bg-amber-700"
          >
            Today
          </Link>
          <Link
            to="/progress"
            className="flex min-h-12 items-center justify-center rounded-2xl bg-emerald-600 px-4 py-3 font-semibold text-white transition hover:bg-emerald-700"
          >
            Progress
          </Link>
        </div>
        <Link
          to="/foods"
          className="mt-3 flex min-h-12 items-center justify-center rounded-2xl border border-stone-200 bg-white px-4 py-3 font-semibold text-stone-800 transition hover:bg-stone-50"
        >
          Search foods &amp; scan barcodes
        </Link>
        <Link
          to="/recipes"
          className="mt-3 flex min-h-12 items-center justify-center rounded-2xl border border-stone-200 bg-white px-4 py-3 font-semibold text-stone-800 transition hover:bg-stone-50"
        >
          My recipes
        </Link>
        <button
          type="button"
          onClick={onLogout}
          className="mt-8 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-50"
        >
          Log out
        </button>
      </div>
    </main>
  )
}
