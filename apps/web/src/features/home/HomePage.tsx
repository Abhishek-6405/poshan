import { useNavigate } from 'react-router-dom'
import { api, useAuthStore } from '../../lib/api.ts'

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

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-lg flex-col justify-center px-4 py-10">
      <div className="rounded-3xl bg-white/80 p-8 shadow-sm ring-1 ring-amber-100 backdrop-blur">
        <p className="text-sm font-semibold tracking-wide text-amber-700 uppercase">
          Poshan
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-stone-900">
          Hello, {name}
        </h1>
        <p className="mt-3 text-lg text-stone-600">
          You&apos;re signed in. Onboarding and food logging come next.
        </p>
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
