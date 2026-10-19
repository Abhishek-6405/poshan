import { create } from "zustand";
import type { AuthUser, MeResponse } from "@poshan/shared";
import { createApiClient } from "@poshan/api-client";
import { setLanguage } from "../i18n/index.ts";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

type AuthState = {
  user: AuthUser | null;
  accessToken: string | null;
  ready: boolean;
  /** Full /me payload (profile, goal, targets); loaded lazily after login. */
  me: MeResponse | null;
  setSession: (user: AuthUser, accessToken: string) => void;
  clearSession: () => void;
  setReady: (ready: boolean) => void;
  setMe: (me: MeResponse | null) => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  ready: false,
  me: null,
  setSession: (user, accessToken) =>
    set((state) => ({
      user,
      accessToken,
      me: state.me?.user.id === user.id ? state.me : null,
    })),
  clearSession: () => set({ user: null, accessToken: null, me: null }),
  setReady: (ready) => set({ ready }),
  setMe: (me) => {
    if (me?.onboardingCompleted) setLanguage(me.settings.language);
    set(me ? { me, user: me.user } : { me });
  },
}));

export const api = createApiClient({
  baseUrl: API_URL,
  getAccessToken: () => useAuthStore.getState().accessToken,
  setAccessToken: (token) => {
    if (!token) {
      useAuthStore.getState().clearSession();
      return;
    }
    useAuthStore.setState({ accessToken: token });
  },
});

/** Fetches /me and caches it in the store. */
export async function loadMe(): Promise<MeResponse> {
  const userId = useAuthStore.getState().user?.id;
  const accessToken = useAuthStore.getState().accessToken;
  const me = await api.getMe();
  const current = useAuthStore.getState();
  if (
    current.user?.id === userId &&
    current.accessToken === accessToken &&
    me.user.id === userId
  ) {
    current.setMe(me);
  }
  return me;
}

let refreshInFlight: ReturnType<typeof api.refresh> | null = null;

/** Refresh tokens rotate, so parallel refreshes would log the user out; share one call. */
export function refreshSessionOnce(): ReturnType<typeof api.refresh> {
  refreshInFlight ??= api.refresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}
