import { ApiHttpError, MealAcknowledgementError, type MealWriteRequestOptions, type MealWriteResponse } from "@poshan/api-client";
import { localDateOf, type DaySummary } from "@poshan/shared";
import { createElement, useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Link, useLocation } from "react-router-dom";
import { locale, t, useLocale } from "../i18n/index.ts";
import { dateRoute, dateText, loggingTimestamp } from "../features/today/diary.ts";
import { announceRewards } from "./rewards.ts";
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
  kind: "CREATE" | "LOG_AGAIN";
  scope?: string;
  session: number;
  keyed: boolean;
  issue?: "acknowledgement" | "conflict" | "date" | "auth";
  authRevision?: number;
  phase: "pending" | "confirmed" | "rejected" | "ambiguous";
};
type Lease = object;
type Receipt = Pick<Operation, "id" | "date" | "phase"> & {
  summary?: DaySummary;
  notice?: "recovered" | "deleted";
};

export function mealOperationId(crypto: Pick<Crypto, "getRandomValues"> & Partial<Pick<Crypto, "randomUUID">> = globalThis.crypto) {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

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
  kind?: Operation["kind"];
  onSend?: () => void;
};

export function createMealWrites(config: {
  enabled?: boolean;
  auth?: () => { account?: string; authenticated: boolean; revision?: number };
} = {}) {
  let generation = 0;
  let active: Lease | null = null;
  let snapshot: Operation | "pending" | null = null;
  let receipt: Receipt | null = null;
  let resend: (() => Promise<MealWriteResponse>) | null = null;
  let acknowledgementFailed = false;
  const listeners = new Set<() => void>();
  function publish(value: typeof snapshot) {
    snapshot = value;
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
  function scopeIsCurrent(operation: Operation) {
    return generation === operation.session &&
      (!operation.keyed || config.auth?.().account === operation.scope);
  }
  function canRetry(operation: Operation) {
    return !!(operation.keyed && resend && !active && !acknowledgementFailed &&
      operation.phase === "ambiguous" && scopeIsCurrent(operation) && config.auth?.().authenticated &&
      operation.issue !== "conflict" && operation.issue !== "date" &&
      (operation.issue !== "auth" || operation.authRevision !== config.auth?.().revision));
  }
  async function attempt<Result extends MealWriteResponse>(
    operation: Operation, send: () => Promise<Result>, lease: Lease,
    options: { ownsLease: boolean; retrying?: boolean; expectedDay: boolean; current?: () => boolean },
  ): Promise<Result> {
    publish({ ...operation, phase: "pending" });
    if (!scopeIsCurrent(operation)) throw new MealWriteError("stale");
    const authAtSend = config.auth?.().revision;
    let result: Result;
    try {
      result = await send();
      if (operation.keyed && result.idempotencyStatus !== "created" && result.idempotencyStatus !== "replayed")
        throw new MealAcknowledgementError();
      if (options.expectedDay && result.day.date !== operation.date)
        throw new MealWriteError("ambiguous");
    } catch (error) {
      if (!scopeIsCurrent(operation)) throw new MealWriteError("stale");
      const http = error instanceof ApiHttpError ? error : null;
      let issue: Operation["issue"];
      if (operation.keyed) {
        if (error instanceof MealAcknowledgementError) {
          acknowledgementFailed = true;
          issue = "acknowledgement";
        } else if (http?.status === 409 && http.code === "MEAL_IDEMPOTENCY_CONFLICT") issue = "conflict";
        else if (http?.status === 409 && http.code === "MEAL_LOGGING_DATE_CHANGED") issue = "date";
        else if (http?.status === 401 && options.retrying) issue = "auth";
      }
      // A retry's 401 says nothing about the original, possibly committed write.
      const rejected = http?.status === 401 && !options.retrying;
      const phase = rejected ? "rejected" : "ambiguous";
      receipt = { id: operation.id, date: operation.date, phase };
      if (rejected) resend = null;
      publish({ ...operation, phase, issue, authRevision: authAtSend });
      if (options.ownsLease) release(lease);
      else if (rejected) publish("pending");
      if (options.current?.() === false) throw new MealWriteError("stale");
      throw rejected ? error : new MealWriteError("ambiguous");
    }
    if (!scopeIsCurrent(operation)) throw new MealWriteError("stale");
    resend = null;
    const replayed = operation.keyed && result.idempotencyStatus === "replayed";
    const recovered = replayed || options.retrying;
    receipt = {
      id: operation.id, date: result.day.date, phase: "confirmed",
      ...(recovered && { summary: result.day, notice: replayed && result.meal === null ? "deleted" : "recovered" }),
    };
    publish({ ...operation, date: result.day.date, phase: "confirmed" });
    if (options.ownsLease) release(lease);
    else publish("pending");
    if (options.current?.() === false) throw new MealWriteError("stale");
    return replayed ? { ...result, rewards: undefined } : result;
  }

  async function write<Body extends object, Result extends MealWriteResponse>(
    body: Body,
    day: string | null,
    timezone: string,
    send: (request: Body & { loggedAt?: string }, keyed?: MealWriteRequestOptions) => Promise<Result>,
    options: WriteOptions = {},
  ): Promise<Result> {
    if (options.current?.() === false) throw new MealWriteError("stale");
    const keyed = config.enabled === true;
    const auth = config.auth?.();
    if (keyed && (!auth?.account || !auth.authenticated)) throw new MealWriteError("stale");
    if (keyed && acknowledgementFailed) throw new MealWriteError("ambiguous");
    const now = options.now ?? new Date();
    const date = options.expectedDay ?? day ?? localDateOf(now, timezone);
    const loggedAt = options.copyTimestamp ?? loggingTimestamp(day, timezone, now) ?? (keyed ? now.toISOString() : undefined);
    if (loggedAt && localDateOf(new Date(loggedAt), timezone) !== date)
      throw new MealWriteError("day-changed");
    if (!loggedAt && options.expectedDay && localDateOf(new Date(), timezone) !== date)
      throw new MealWriteError("day-changed");
    const payload = freezePayload(JSON.parse(JSON.stringify(
      loggedAt ? { ...body, loggedAt } : body,
    )) as Body & { loggedAt?: string });
    const operation: Operation = {
      id: mealOperationId(), date, startedAt: now.toISOString(), payload, keyed,
      phase: "pending", label: options.label, undated: !loggedAt, kind: options.kind ?? "CREATE",
      session: generation, scope: keyed ? auth?.account : undefined,
    };
    const ownsLease = options.lease === undefined;
    const lease = options.lease ?? reserve();
    if (active !== lease) throw new MealWriteError("stale");
    if (!ownsLease && snapshot !== "pending") throw new MealWriteError("pending");
    const transport = () => send(payload, keyed ? { idempotencyKey: operation.id, intendedDay: date } : undefined);
    resend = keyed ? transport : null;
    return attempt(operation, () => {
      options.onSend?.();
      return transport();
    }, lease, {
      ownsLease, expectedDay: keyed || day !== null || !!options.expectedDay, current: options.current,
    });
  }

  async function retry(id: string, current?: () => boolean) {
    const original = snapshot;
    if (!original || original === "pending" || id !== original.id || !canRetry(original) ||
        !resend || current?.() === false) return;
    const lease = {};
    active = lease;
    return attempt(original, resend, lease, { ownsLease: true, retrying: true, expectedDay: true, current });
  }

  return {
    reserve, release, write, retry, canRetry,
    get: () => snapshot,
    receipt: () => receipt,
    retryBlocked: () => acknowledgementFailed,
    generation: () => generation,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    acknowledge(id: string, reviewedDay: string) {
      if (!active && snapshot && snapshot !== "pending" && snapshot.phase === "ambiguous" &&
          snapshot.id === id && snapshot.date === reviewedDay) {
        resend = null;
        publish(null);
      }
    },
    reset() {
      generation += 1;
      active = null;
      resend = null;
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

let authRevision = 0;
export const mealWrites = createMealWrites({
  enabled: import.meta.env?.VITE_MEAL_IDEMPOTENCY === "verified",
  auth: () => {
    const { user, accessToken } = useAuthStore.getState();
    return { account: user?.id, authenticated: !!accessToken, revision: authRevision };
  },
});
useAuthStore.subscribe((state, previous) => {
  if (state.accessToken !== previous.accessToken) authRevision += 1;
  if (state.user?.id !== previous.user?.id || !state.accessToken ||
      (state.user !== previous.user && state.accessToken !== previous.accessToken))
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
  return <Body extends object, Result extends MealWriteResponse>(
    body: Body, day: string | null, timezone: string,
    send: (request: Body & { loggedAt?: string }, keyed?: MealWriteRequestOptions) => Promise<Result>,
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
  const receipt = useMealWriteReceipt();
  const capture = useMealWriteScope();
  useAuthStore(() => authRevision);
  if (status === "pending" || status?.phase === "pending")
    return createElement("p", { role: "status", className: "text-sm text-muted" }, t("A meal is being saved."));
  if (status?.phase !== "ambiguous") {
    if (mealWrites.retryBlocked())
      return createElement("p", { role: "alert" }, t("The server did not confirm duplicate protection. Check Food Log and verify server support before sending another meal."));
    if (!receipt?.notice) return null;
    return createElement("p", { role: "status", className: "text-sm text-muted" },
      receipt.notice === "deleted"
        ? t("The original request was saved, but its meal is no longer in Food Log.")
        : t("The unresolved meal request was recovered."));
  }
  const message = status.issue === "conflict"
    ? t("This request conflicts with a saved operation. Check Food Log before starting a new meal.")
    : status.issue === "date"
      ? t("The intended logging date changed. Check Food Log before starting a new meal.")
      : status.issue === "acknowledgement"
        ? t("The server did not confirm duplicate protection. Check Food Log and verify server support before sending another meal.")
        : status.issue === "auth"
          ? t("Your earlier meal may still be saved. Check your session before trying again.")
          : t("This meal may have been saved. Check Food Log before submitting again.");
  return createElement("section", { className: "card space-y-2" },
    createElement("p", { role: "alert" }, message),
    createElement("p", null, t("Logging for {{date}}", { date: dateText(status.date, locale(), { dateStyle: "long" }) })),
    status.undated && createElement("p", null, t("If the date changed while saving, also check the next day.")),
    status.label && createElement("p", null, status.label),
    mealWrites.canRetry(status) && createElement("button", {
      type: "button", className: "min-h-11 font-semibold text-mango-deep",
      onClick: () => {
        const current = capture();
        void mealWrites.retry(status.id, current).then(result => {
          if (current() && result?.idempotencyStatus === "created" && result.rewards)
            announceRewards(result.rewards, t("The unresolved meal request was recovered."));
        }).catch(() => { /* The shared status renders the outcome. */ });
      },
    }, t("Retry the same meal request")),
    reviewedDay === status.date
      ? createElement("button", { type: "button", className: "min-h-11 font-semibold text-mango-deep",
          onClick: () => mealWrites.acknowledge(status.id, reviewedDay) },
        status.issue === "acknowledgement" ? t("I checked Food Log.") : t("I checked Food Log. Allow a new meal."))
      : createElement(Link, { to: dateRoute("/today", status.date), state: { mealReview: true },
          className: "inline-flex min-h-11 items-center font-semibold text-mango-deep" },
        t("Check Food Log")),
  );
}
