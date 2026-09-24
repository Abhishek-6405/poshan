import { APP_NAME } from '@poshan/shared'
import './App.css'

function App() {
  return (
    <main className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center gap-6 px-6 py-12 text-center">
      <p className="text-sm font-medium tracking-wide text-amber-700 uppercase">
        Step B · Setup
      </p>
      <h1 className="text-5xl font-semibold tracking-tight text-stone-900">
        {APP_NAME}
      </h1>
      <p className="max-w-md text-lg text-stone-600">
        Eat smarter without feeling like you&apos;re doing homework.
      </p>
      <p className="rounded-2xl bg-white/70 px-4 py-3 text-sm text-stone-500 shadow-sm">
        Web app is ready. Next: database (Step C), then auth.
      </p>
    </main>
  )
}

export default App
