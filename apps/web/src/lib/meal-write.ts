import { ApiHttpError } from "@poshan/api-client";
import { localDateOf } from "@poshan/shared";
import { createElement, useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Link, useLocation } from "react-router-dom";
import { locale, t, useLocale } from "../i18n/index.ts";
import { dateRoute, dateText, loggingTimestamp } from "../features/today/diary.ts";
import { useAuthStore } from "./api.ts";

const pendingMessage = "A meal is being saved.";
const ambiguousMessage = "This meal may have been saved. Check Food Log before submitting again.";

type Operation = {
  id: string;
  date: string;
  startedAt: string;
  payload: Readonly<object>;
  label?: string;
  undated: boolean;
  phase: "pending" | "confirmed" | "rejected" | "ambiguous";
};
type Lease = object;
type Receipt = Pick<Operation, "id" | "date" | "phase">;

export class MealWriteError extends Error {
  readonly kind: "pending" | "ambiguous" | "stale" | "day-changed";

  constructor(kind: MealWriteError["kind"]) {
    super(kind === "pending" ? pendingMessage : kind === "ambiguous" ? ambiguousMessage :
      kind === "day-changed" ? "The local day changed. Review the copy date before continuing." : "");
    this.kind = kind;
  }
}

export function mealWriteStale(error: unknown): boolean {
  return error instanceof MealWriteError && error.kind === "stale";
}

function freezePayload<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezePayload(child);
    Object.freeze(value);
  }
  return value;
}

type WriteOptions = {
  current?: () => boolean;
  lease?: Lease;
  now?: Date;
  copyTimestamp?: string;
  expectedDay?: string;
  label?: string;
};

export function createMealWrites() {
  let generation = 0;
  let active: Lease | null = null;
  let snapshot: Operation | "pending" | null = null;
  let receipt: Receipt | null = null;
  const listeners = new Set<() => void>();
  function publish(value: typeof snapshot) {
    snapshot = value;
    if (value && value !== "pending" && value.phase !== "pending") {
      receipt = { id: value.id, date: value.date, phase: value.phase };
    }
    for (const listener of listeners) listener();
  }
  function reserve(): Lease {
    if (snapshot && snapshot !== "pending" && snapshot.phase === "ambiguous")
      throw new MealWriteError("ambiguous");
    if (active) throw new MealWriteError("pending");
    const lease = {};
    active = lease;
    publish("pending");
    return lease;
  }
  function release(lease: Lease) {
    if (active !== lease) return;
    active = null;
    if (snapshot === "pending" || snapshot?.phase !== "ambiguous") publish(null);
  }
  async function write<Body extends object, Result extends { day: { date: string } }>(
    body: Body,
    day: string | null,
    timezone: string,
    send: (request: Body & { loggedAt?: string }) => Promise<Result>,
    options: WriteOptions = {},
  ): Promise<Result> {
    if (options.current?.() === false) throw new MealWriteError("stale");
    const now = options.now ?? new Date();
    const date = options.expectedDay ?? day ?? localDateOf(now, timezone);
    const loggedAt = options.copyTimestamp ?? loggingTimestamp(day, timezone, now);
    if (options.copyTimestamp && localDateOf(new Date(options.copyTimestamp), timezone) !== date)
      throw new MealWriteError("day-changed");
    if (!loggedAt && options.expectedDay && localDateOf(new Date(), timezone) !== date)
      throw new MealWriteError("day-changed");
    const payload = freezePayload(JSON.parse(JSON.stringify(
      loggedAt ? { ...body, loggedAt } : body,
    )) as Body & { loggedAt?: string });
    const operation: Operation = {
      id: globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),
        (byte) => byte.toString(16).padStart(2, "0")).join(""),
      date, startedAt: now.toISOString(), payload,
      phase: "pending", label: options.label, undated: !loggedAt,
    };
    const ownLease = options.lease === undefined;
    const lease = options.lease ?? reserve();
    if (active !== lease) throw new MealWriteError("stale");
    if (!ownLease && snapshot !== "pending") throw new MealWriteError("pending");
    const session = generation;
    publish(operation);
    let result: Result;
    try {
      result = await send(payload);
      if ((day !== null || options.expectedDay) && result.day.date !== date)
        throw new MealWriteError("ambiguous");
    } catch (error) {
      if (generation !== session) throw new MealWriteError("stale");
      // A guard rejection is pre-write. Other errors can arrive after persistence.
      const rejected = error instanceof ApiHttpError && error.status === 401;
      publish({ ...operation, phase: rejected ? "rejected" : "ambiguous" });
      if (ownLease) release(lease);
      else if (rejected) publish("pending");
      if (options.current?.() === false) throw new MealWriteError("stale");
      throw rejected ? error : new MealWriteError("ambiguous");
    }
    if (generation !== session) throw new MealWriteError("stale");
    publish({ ...operation, date: result.day.date, phase: "confirmed" });
    if (ownLease) release(lease);
    else publish("pending");
    if (options.current?.() === false) throw new MealWriteError("stale");
    return result;
  }
  return {
    reserve, release, write,
    get: () => snapshot,
    receipt: () => receipt,
    generation: () => generation,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    acknowledge(id: string, reviewedDay: string) {
      if (!active && snapshot && snapshot !== "pending" && snapshot.phase === "ambiguous" &&
          snapshot.id === id && snapshot.date === reviewedDay) publish(null);
    },
    reset() {
      generation += 1;
      active = null;
      receipt = null;
      publish(null);
    },
  };
}

export async function copyMealOperations<T>(
  items: T[], write: (item: T) => Promise<void>, current = () => true,
) {
  const succeeded: T[] = [];
  const remaining: T[] = [];
  let unresolved: T | undefined;
  for (const [index, item] of items.entries()) {
    if (!current()) {
      remaining.push(...items.slice(index));
      break;
    }
    try {
      await write(item);
      succeeded.push(item);
    } catch (error) {
      if (!(error instanceof MealWriteError)) {
        remaining.push(item);
        continue;
      }
      if (error.kind === "stale") throw error;
      if (error.kind === "ambiguous") unresolved = item;
      else remaining.push(item);
      remaining.push(...items.slice(index + 1));
      break;
    }
  }
  return { succeeded, remaining, unresolved };
}

export const mealWrites = createMealWrites();
useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id || !state.accessToken)
    mealWrites.reset();
});

/** Capture a screen instance before starting, including changes made within its route. */
export function useMealWriteScope(context?: string) {
  const { key } = useLocation();
  const scope = useRef<object | null>(null);
  useLayoutEffect(() => {
    scope.current = {};
    return () => { scope.current = null; };
  }, [key, context]);
  return useCallback(() => {
    const current = scope.current;
    const account = useAuthStore.getState().user?.id;
    const session = mealWrites.generation();
    return () => current !== null && current === scope.current && !!account &&
      session === mealWrites.generation() && account === useAuthStore.getState().user?.id &&
      !!useAuthStore.getState().accessToken;
  }, []);
}

export function useMealWrite() {
  const capture = useMealWriteScope();
  return <Body extends object, Result extends { day: { date: string } }>(
    body: Body, day: string | null, timezone: string,
    send: (request: Body & { loggedAt?: string }) => Promise<Result>,
    options: WriteOptions = {},
  ) => {
    const current = capture();
    return mealWrites.write(body, day, timezone, send, {
      ...options, current: () => current() && options.current?.() !== false,
    });
  };
}

export function useMealWriteStatus() {
  return useSyncExternalStore(mealWrites.subscribe, mealWrites.get);
}

export function useMealWriteReceipt() {
  return useSyncExternalStore(mealWrites.subscribe, mealWrites.receipt);
}

export function MealWriteFeedback({ reviewedDay }: { reviewedDay?: string }) {
  useLocale();
  const status = useMealWriteStatus();
  if (status === "pending" || status?.phase === "pending")
    return createElement("p", { role: "status", className: "text-sm text-muted" }, t("A meal is being saved."));
  if (status?.phase !== "ambiguous") return null;
  return createElement("section", { className: "card space-y-2" },
    createElement("p", { role: "alert" }, t("This meal may have been saved. Check Food Log before submitting again.")),
    createElement("p", null, t("Logging for {{date}}", { date: dateText(status.date, locale(), { dateStyle: "long" }) })),
    status.undated && createElement("p", null, t("If the date changed while saving, also check the next day.")),
    status.label && createElement("p", null, status.label),
    reviewedDay === status.date
      ? createElement("button", { type: "button", className: "min-h-11 font-semibold text-mango-deep",
          onClick: () => mealWrites.acknowledge(status.id, reviewedDay) },
        t("I checked Food Log. Allow a new meal."))
      : createElement(Link, { to: dateRoute("/today", status.date), state: { mealReview: true },
          className: "inline-flex min-h-11 items-center font-semibold text-mango-deep" },
        t("Check Food Log")),
  );
}
