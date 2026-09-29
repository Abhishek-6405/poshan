import { create } from 'zustand'
import type { Rewards } from '@poshan/shared'
import { useToastStore } from './toast.ts'

type LevelUp = NonNullable<Rewards['levelUp']>

type CelebrationState = {
  levelUp: LevelUp | null
  show: (levelUp: LevelUp) => void
  dismiss: () => void
}

export const useCelebrationStore = create<CelebrationState>((set) => ({
  levelUp: null,
  show: (levelUp) => set({ levelUp }),
  dismiss: () => set({ levelUp: null }),
}))

/** Toast for a logging action plus any XP earned, and the level-up celebration if Mango grew. */
export function announceRewards(rewards: Rewards | undefined, baseMessage: string) {
  const extra = rewards?.message ? ` ${rewards.message}` : ''
  useToastStore.getState().show({ message: `${baseMessage}${extra}` }, 4500)
  if (rewards?.levelUp) useCelebrationStore.getState().show(rewards.levelUp)
}
