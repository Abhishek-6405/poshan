import { t } from "../i18n/index.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import type { WorldState } from "@poshan/shared";
import { api } from "./api.ts";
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
    try {
      const data = await api.getWorld();
      if (mounted.current && request === generation.current) setWorld(data);
    } catch (err) {
      if (!mounted.current || request !== generation.current) return;
      setError(
        err instanceof Error ? err.message : t("Could not load buddy world"),
      );
    }
  }, [setWorld]);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => {
      mounted.current = false;
      generation.current += 1;
    };
  }, [refresh]);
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
