import { t } from "../i18n/index.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiHttpError } from "@poshan/api-client";
import type { WorldState } from "@poshan/shared";
import { api, refreshSessionOnce, useAuthStore } from "./api.ts";
import { useToastStore } from "./toast.ts";

export function useWorld() {
  const [world, setSnapshot] = useState<WorldState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const snapshot = useRef<WorldState | null>(null);
  const generation = useRef(0);
  const mounted = useRef(false);
  const getSnapshot = useCallback(() => snapshot.current, []);
  const setWorld = useCallback((data: WorldState | null) => {
    if (!mounted.current) return;
    generation.current += 1;
    snapshot.current = data;
    setSnapshot(data);
    setError("");
  }, []);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    const { user, accessToken } = useAuthStore.getState();
    if (!user) return;
    const isCurrent = () =>
      mounted.current && request === generation.current &&
      useAuthStore.getState().user?.id === user.id;
    try {
      let data: WorldState;
      try {
        data = await api.getWorld();
      } catch (err) {
        if (!(err instanceof ApiHttpError) || err.status !== 401) throw err;
        if (!isCurrent()) return;
        const currentToken = useAuthStore.getState().accessToken;
        if (!currentToken || currentToken === accessToken) {
          const refreshed = await refreshSessionOnce();
          if (!isCurrent()) return;
          if (refreshed.user.id !== user.id) throw err;
        }
        if (!useAuthStore.getState().accessToken) throw err;
        data = await api.getWorld();
      }
      if (isCurrent()) setWorld(data);
    } catch (err) {
      if (!isCurrent()) return;
      setError(
        err instanceof Error ? err.message : t("Could not load buddy world"),
      );
    }
  }, [setWorld]);
  useEffect(() => {
    mounted.current = true;
    const unsubscribe = useAuthStore.subscribe((state, previous) => {
      if (state.user?.id !== previous.user?.id) setWorld(null);
    });
    void refresh();
    return () => {
      unsubscribe();
      mounted.current = false;
      generation.current += 1;
    };
  }, [refresh, setWorld]);
  async function run(action: () => Promise<WorldState>, message: string) {
    setBusy(true);
    setError("");
    try {
      setWorld(await action());
      if (message) useToastStore.getState().show({ message });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("Could not complete that action"),
      );
    } finally {
      setBusy(false);
    }
  }
  return { world, error, busy, run, refresh, setWorld, getSnapshot };
}
