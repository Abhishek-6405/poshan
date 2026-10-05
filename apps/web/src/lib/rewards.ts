import { create } from 'zustand';
import type { Rewards } from '@poshan/shared';
import { useToastStore } from './toast.ts';

type CelebrationState = {
  levelUp: Rewards | null;
  show: (rewards: Rewards) => void;
  dismiss: () => void;
};

export const useCelebrationStore = create<CelebrationState>((set) => ({
  levelUp: null,
  show: (levelUp) => set({ levelUp }),
  dismiss: () => set({ levelUp: null }),
}));

/** Keeps the actual award payload for the celebration. */
export function announceRewards(
  rewards: Rewards | undefined,
  baseMessage: string,
) {
  const extra = rewards?.message ? ` ${rewards.message}` : '';
  useToastStore.getState().show({ message: `${baseMessage}${extra}` }, 4500);
  if (rewards?.levelUp) useCelebrationStore.getState().show(rewards);
}
