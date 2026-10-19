import { t } from "../i18n/index.ts";
import { useEffect, useState } from "react";
import type { WorldState } from "@poshan/shared";
import { api } from "./api.ts";
import { useToastStore } from "./toast.ts";

export function useWorld() {
  const [world, setWorld] = useState<WorldState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    try {
      setWorld(await api.getWorld());
      setError("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Could not load buddy world"),
      );
    }
  };
  useEffect(() => {
    let active = true;
    api
      .getWorld()
      .then((data) => {
        if (active) {
          setWorld(data);
          setError("");
        }
      })
      .catch((err: unknown) => {
        if (active)
          setError(
            err instanceof Error
              ? err.message
              : t("Could not load buddy world"),
          );
      });
    return () => {
      active = false;
    };
  }, []);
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
  return { world, error, busy, run, refresh, setWorld };
}
