import { create } from 'zustand';

export type Toast = {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

type ToastState = {
  toast: Toast | null;
  show: (toast: Omit<Toast, 'id'>, durationMs?: number) => void;
  dismiss: (id?: number) => void;
};

let nextId = 1;
let timer: number | undefined;

/** One toast at a time; a new one replaces the old. */
export const useToastStore = create<ToastState>((set, get) => ({
  toast: null,
  show: (toast, durationMs = 3500) => {
    const id = nextId++;
    window.clearTimeout(timer);
    set({ toast: { ...toast, id } });
    timer = window.setTimeout(() => get().dismiss(id), durationMs);
  },
  dismiss: (id) => {
    if (id === undefined || get().toast?.id === id) set({ toast: null });
  },
}));

const CHEERS = [
  'Logged! Nice one.',
  'Added. Your buddy is proud of you!',
  'Got it — keep it up!',
  'Logged. Every entry counts.',
];

export function cheer(): string {
  return CHEERS[Math.floor(Math.random() * CHEERS.length)] ?? CHEERS[0]!;
}
