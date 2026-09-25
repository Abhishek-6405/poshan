import { create } from 'zustand'
import type { AuthUser } from '@poshan/shared'
import { createApiClient } from '@poshan/api-client'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

type AuthState = {
  user: AuthUser | null
  accessToken: string | null
  ready: boolean
  setSession: (user: AuthUser, accessToken: string) => void
  clearSession: () => void
  setReady: (ready: boolean) => void
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  ready: false,
  setSession: (user, accessToken) => set({ user, accessToken }),
  clearSession: () => set({ user: null, accessToken: null }),
  setReady: (ready) => set({ ready }),
}))

export const api = createApiClient({
  baseUrl: API_URL,
  getAccessToken: () => useAuthStore.getState().accessToken,
  setAccessToken: (token) => {
    if (!token) {
      useAuthStore.getState().clearSession()
      return
    }
    useAuthStore.setState({ accessToken: token })
  },
})
