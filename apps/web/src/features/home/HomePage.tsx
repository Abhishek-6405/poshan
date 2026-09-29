import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Line, LineChart, ResponsiveContainer, YAxis } from 'recharts'
import type { CompanionView, DashboardToday, StreakSummary } from '@poshan/shared'
import { Companion } from '../../components/Companion.tsx'
import { MacroRings } from '../../components/MacroRings.tsx'
import { api, useAuthStore } from '../../lib/api.ts'
import { MEAL_TYPE_LABELS } from '../../lib/day.ts'
import { HabitList, TargetGrid } from '../onboarding/OnboardingPage.tsx'

function CompanionProgress({ companion, gentle }: { companion: CompanionView; gentle: boolean }) {
  const span = companion.nextStageXp ? companion.nextStageXp - companion.stageMinXp : 1
  const pct = companion.nextStageXp ? Math.min(100, ((companion.xp - companion.stageMinXp) / span) * 100) : 100
  return (
    <div className="mt-3">
      <div className="flex justify-between text-xs text-stone-600">
        <span className="font-semibold text-amber-800">{companion.stageName}</span>
        <span>
          {gentle
            ? 'Growing with every check-in'
            : companion.nextStageXp
              ? `${companion.xp} / ${companion.nextStageXp} XP`
              : `${companion.xp} XP · fully grown!`}
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-amber-100" aria-hidden>
        <div className="h-full rounded-full bg-amber-500 transition-all duration-700" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

const MARK_STYLES = {
  logged: 'bg-amber-500',
  frozen: 'bg-sky-400',
  missed: 'bg-stone-200',
  pending: 'bg-white ring-2 ring-amber-300',
} as const

function StreakCard({ streak, gentle }: { streak: StreakSummary; gentle: boolean }) {
  return (
    <section className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-stone-200">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-stone-900">
          {gentle || streak.current === 0 ? 'Logging streak' : `🔥 ${streak.current}-day streak`}
        </h2>
        {streak.freezesAvailable > 0 && !gentle ? (
          <span className="text-xs font-medium text-sky-700">
            ❄ {streak.freezesAvailable} freeze{streak.freezesAvailable > 1 ? 's' : ''}
          </span>
        ) : null}
      </div>
      <ol className="mt-2 flex gap-1.5" aria-label="Last 7 days">
        {streak.lastSevenDays.map((d) => (
          <li key={d.date} className={`h-3 flex-1 rounded-full ${MARK_STYLES[d.mark]}`} title={`${d.date}: ${d.mark}`} />
        ))}
      </ol>
      <p className="mt-2 text-sm text-stone-600">
        {gentle && /\d/.test(streak.message) ? 'You are building a lovely logging habit.' : streak.message}
      </p>
    </section>
  )
}

function HabitProgress({ habits }: { habits: DashboardToday['habits'] }) {
  const items = [
    ...(['BREAKFAST', 'LUNCH', 'DINNER'] as const).map((t) => ({
      label: `Logged ${MEAL_TYPE_LABELS[t].toLowerCase()}`,
      done: habits.mealTypesLogged.includes(t),
    })),
    { label: 'Reached your protein goal', done: habits.proteinHit },
    { label: 'Checked in on the scale this week', done: habits.weighedInThisWeek },
  ]
  return (
    <ul className="mt-4 flex flex-col gap-2" aria-label="Today's habits">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-stone-200">
          <span
            aria-hidden
            className={`flex size-6 items-center justify-center rounded-full text-sm font-bold ${
              item.done ? 'bg-emerald-500 text-white' : 'bg-stone-100 text-stone-400'
            }`}
          >
            {item.done ? '✓' : ''}
          </span>
          <span className={item.done ? 'text-stone-900' : 'text-stone-600'}>{item.label}</span>
          <span className="sr-only">{item.done ? 'done' : 'not yet'}</span>
        </li>
      ))}
    </ul>
  )
}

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
  const [dash, setDash] = useState<DashboardToday | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    api
      .getDashboard()
      .then(setDash)
      .catch(() => setLoadFailed(true))
  }, [])

  const mood = dash?.companion.mood ?? 'happy'
  const companionMessage = !dash
    ? gentle
      ? 'Small habits add up. Here is what to focus on today.'
      : "Here are today's targets."
    : mood === 'sleepy'
      ? "I'm a little sleepy… log a meal and I'll perk right up!"
      : mood === 'proud'
        ? "You're doing wonderfully today. I'm so proud!"
        : 'Yay, you logged today! Keep it going.'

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
          <Companion size={88} mood={mood} message={companionMessage} />
        </div>
        {dash ? <CompanionProgress companion={dash.companion} gentle={gentle} /> : null}

        {dash?.care ? (
          <section className="mt-4 rounded-2xl bg-sky-50 p-4 text-sm text-sky-900 ring-1 ring-sky-100" role="note">
            {dash.care.message}
          </section>
        ) : null}

        {gentle ? (
          <>
            {dash ? <HabitProgress habits={dash.habits} /> : null}
            <HabitList dietType={me?.profile?.dietType} />
          </>
        ) : dash?.day.targets ? (
          <section className="mt-5">
            <MacroRings totals={dash.day.totals} targets={dash.day.targets} />
            {dash.day.remaining ? (
              <p className="mt-3 text-center text-sm text-stone-600">
                {dash.day.remaining.caloriesKcal >= 0
                  ? `${dash.day.remaining.caloriesKcal.toLocaleString('en-IN')} kcal remaining today`
                  : `${Math.abs(dash.day.remaining.caloriesKcal).toLocaleString('en-IN')} kcal over today — that's okay, tomorrow is a new day`}
              </p>
            ) : null}
          </section>
        ) : loadFailed && target ? (
          <TargetGrid
            calories={target.caloriesKcal}
            protein={target.proteinG}
            carbs={target.carbsG}
            fat={target.fatG}
          />
        ) : !dash && !loadFailed ? (
          <p className="mt-4 text-stone-600">Loading…</p>
        ) : (
          <p className="mt-4 text-stone-600">Your targets will show here once your goal is set.</p>
        )}

        {dash ? <StreakCard streak={dash.streak} gentle={gentle} /> : null}

        {dash?.weekly ? (
          <section className="mt-4 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-100">
            <h2 className="font-semibold text-stone-900">This week</h2>
            {gentle ? (
              <p className="mt-1 text-sm text-stone-700">
                Your plan updates gently each week based on how you're doing.
              </p>
            ) : (
              <>
                <p className="mt-1 text-sm text-stone-700">{dash.weekly.estimate.explanation}</p>
                <p className="mt-2 text-sm font-medium text-stone-900">
                  Target: {dash.weekly.target.caloriesKcal.toLocaleString('en-IN')} kcal · P{' '}
                  {dash.weekly.target.proteinG} g · C {dash.weekly.target.carbsG} g · F {dash.weekly.target.fatG} g
                </p>
              </>
            )}
          </section>
        ) : null}

        {!gentle && dash && dash.trend.length > 1 ? (
          <Link
            to="/progress"
            className="mt-4 block rounded-2xl bg-white p-4 ring-1 ring-stone-200 transition hover:ring-emerald-300"
            aria-label="Weight trend, open Progress"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-stone-900">Weight trend</span>
              {dash.latestTrendKg ? (
                <span className="text-sm font-semibold text-emerald-700">{dash.latestTrendKg} kg</span>
              ) : null}
            </div>
            <div className="mt-2 h-16" aria-hidden>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dash.trend}>
                  <YAxis hide domain={['dataMin - 0.5', 'dataMax + 0.5']} />
                  <Line type="monotone" dataKey="trendKg" stroke="#059669" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Link>
        ) : null}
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
