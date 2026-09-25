import { useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { LoginPage, SignupPage } from './features/auth/AuthPages.tsx'
import { HomePage } from './features/home/HomePage.tsx'
import { api, useAuthStore } from './lib/api.ts'
import './App.css'

function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const ready = useAuthStore((s) => s.ready)
  if (!ready) {
    return (
      <main className="flex min-h-svh items-center justify-center text-stone-600">
        Loading…
      </main>
    )
  }
  if (!user) {
    return <Navigate to="/login" replace />
  }
  return children
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const user = useAuthStore((s) => s.user)
  const ready = useAuthStore((s) => s.ready)
  if (!ready) {
    return (
      <main className="flex min-h-svh items-center justify-center text-stone-600">
        Loading…
      </main>
    )
  }
  if (user) {
    return <Navigate to="/" replace />
  }
  return children
}

export default function App() {
  const setSession = useAuthStore((s) => s.setSession)
  const clearSession = useAuthStore((s) => s.clearSession)
  const setReady = useAuthStore((s) => s.setReady)

  useEffect(() => {
    let cancelled = false

    async function restore() {
      try {
        const refreshed = await api.refresh()
        if (cancelled) return
        const me = await api.getMe()
        if (cancelled) return
        setSession(me.user, refreshed.accessToken)
      } catch {
        if (!cancelled) clearSession()
      } finally {
        if (!cancelled) setReady(true)
      }
    }

    void restore()
    return () => {
      cancelled = true
    }
  }, [setSession, clearSession, setReady])

  return (
    <Routes>
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <HomePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnlyRoute>
            <SignupPage />
          </PublicOnlyRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
