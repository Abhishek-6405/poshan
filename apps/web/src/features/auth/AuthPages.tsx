import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, useAuthStore } from '../../lib/api.ts'

export function SignupPage() {
  const navigate = useNavigate()
  const setSession = useAuthStore((s) => s.setSession)
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const result = await api.register({
        email,
        password,
        displayName: displayName.trim() || undefined,
      })
      setSession(result.user, result.accessToken)
      navigate('/onboarding', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Create your account" subtitle="Join Poshan in under a minute.">
      <form className="flex w-full flex-col gap-4" onSubmit={onSubmit}>
        <Field
          label="Name"
          type="text"
          value={displayName}
          onChange={setDisplayName}
          autoComplete="name"
          placeholder="What should we call you?"
        />
        <Field
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          required
        />
        <Field
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          required
          hint="At least 8 characters"
        />
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="mt-2 rounded-2xl bg-amber-600 px-4 py-3 text-base font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
        >
          {loading ? 'Creating…' : 'Sign up'}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-stone-600">
        Already have an account?{' '}
        <Link className="font-medium text-amber-800 underline" to="/login">
          Log in
        </Link>
      </p>
    </AuthShell>
  )
}

export function LoginPage() {
  const navigate = useNavigate()
  const setSession = useAuthStore((s) => s.setSession)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const result = await api.login({ email, password })
      setSession(result.user, result.accessToken)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Log in to keep eating smarter.">
      <form className="flex w-full flex-col gap-4" onSubmit={onSubmit}>
        <Field
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          required
        />
        <Field
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          required
        />
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="mt-2 rounded-2xl bg-amber-600 px-4 py-3 text-base font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
        >
          {loading ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-stone-600">
        New here?{' '}
        <Link className="font-medium text-amber-800 underline" to="/signup">
          Create an account
        </Link>
      </p>
    </AuthShell>
  )
}

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: string
  children: ReactNode
}) {
  return (
    <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="rounded-3xl bg-white/80 p-8 shadow-sm ring-1 ring-amber-100 backdrop-blur">
        <p className="text-sm font-semibold tracking-wide text-amber-700 uppercase">
          Poshan
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-stone-900">
          {title}
        </h1>
        <p className="mt-2 text-stone-600">{subtitle}</p>
        <div className="mt-8">{children}</div>
      </div>
    </main>
  )
}

function Field({
  label,
  type,
  value,
  onChange,
  autoComplete,
  required,
  placeholder,
  hint,
}: {
  label: string
  type: string
  value: string
  onChange: (value: string) => void
  autoComplete?: string
  required?: boolean
  placeholder?: string
  hint?: string
}) {
  return (
    <label className="flex flex-col gap-1.5 text-left">
      <span className="text-sm font-medium text-stone-700">{label}</span>
      <input
        className="rounded-2xl border border-stone-200 bg-white px-4 py-3 text-stone-900 outline-none ring-amber-500/30 focus:ring-2"
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required={required}
        placeholder={placeholder}
      />
      {hint ? <span className="text-xs text-stone-500">{hint}</span> : null}
    </label>
  )
}
