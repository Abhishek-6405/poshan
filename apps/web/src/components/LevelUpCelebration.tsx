import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useCelebrationStore } from '../lib/rewards.ts'
import { Companion } from './Companion.tsx'

/** Short celebration when Mango reaches a new stage. */
export function LevelUpCelebration() {
  const levelUp = useCelebrationStore((s) => s.levelUp)
  const dismiss = useCelebrationStore((s) => s.dismiss)
  const reduceMotion = useReducedMotion()

  return (
    <AnimatePresence>
      {levelUp ? (
        <motion.div
          key="level-up"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 px-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={dismiss}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="level-up-title"
            className="flex max-w-sm flex-col items-center gap-3 rounded-3xl bg-white p-8 text-center shadow-xl"
            initial={reduceMotion ? false : { scale: 0.8, y: 20 }}
            animate={reduceMotion ? {} : { scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <motion.div
              animate={reduceMotion ? {} : { rotate: [0, -8, 8, -4, 0] }}
              transition={{ duration: 0.9, delay: 0.2 }}
            >
              <Companion mood="proud" size={120} />
            </motion.div>
            <h2 id="level-up-title" className="text-2xl font-semibold text-stone-900">
              Mango grew!
            </h2>
            <p className="text-stone-700">
              Mango is now <strong>{levelUp.stageName}</strong>. Your steady habits are paying off.
            </p>
            <button
              type="button"
              onClick={dismiss}
              autoFocus
              className="mt-2 min-h-12 w-full rounded-2xl bg-amber-600 px-4 py-3 font-semibold text-white hover:bg-amber-700"
            >
              Yay!
            </button>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
