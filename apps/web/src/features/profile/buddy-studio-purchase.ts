import type { WorldState } from "@poshan/shared";
import { studioItems } from "./buddy-studio-catalog.ts";

export type OutfitQuote = { itemId: string; price: number };
export type PurchaseStatus = "idle" | "pending" | "uncertain";
export type PurchaseFeedback = "owned" | "insufficient" | "unavailable" | "changed" | "failed" | "uncertain";
export type OutfitPurchase = {
  status: PurchaseStatus;
  submit: (quote: OutfitQuote) => Promise<PurchaseFeedback | undefined>;
  refresh: () => Promise<PurchaseFeedback | undefined>;
};

export function outfitQuote(world: WorldState | null, itemId: string) {
  const item = studioItems(world, false).items.find((entry) => entry.id === itemId);
  const balance = world?.balance;
  if (!item || !Number.isFinite(balance) || balance === undefined || !Number.isFinite(item.price) || item.price < 0) return;
  return { item, balance, remaining: balance - item.price };
}

export function createOutfitPurchase({
  snapshot, adopt, buy, read, status, onOwned,
}: {
  snapshot: () => WorldState | null;
  adopt: (world: WorldState) => void;
  buy: (itemId: string) => Promise<WorldState>;
  read: () => Promise<WorldState>;
  status: (status: PurchaseStatus) => void;
  onOwned?: () => void;
}): Omit<OutfitPurchase, "status"> {
  let pending = false;
  let unresolved: string | undefined;

  function result(world: WorldState, itemId: string): PurchaseFeedback {
    const current = outfitQuote(world, itemId);
    if (current?.item.owned) {
      onOwned?.();
      return "owned";
    }
    if (!current) return "unavailable";
    return current.remaining < 0 ? "insufficient" : "failed";
  }

  async function reconcile(itemId: string): Promise<PurchaseFeedback> {
    try {
      const world = await read();
      adopt(world);
      unresolved = undefined;
      return result(world, itemId);
    } catch {
      unresolved = itemId;
      return "uncertain";
    }
  }

  function begin() {
    pending = true;
    status("pending");
  }

  function end() {
    pending = false;
    status(unresolved ? "uncertain" : "idle");
  }

  return {
    async submit({ itemId, price }) {
      if (pending || unresolved) return;
      const current = outfitQuote(snapshot(), itemId);
      if (!current) return "unavailable";
      if (current.item.owned) return "owned";
      if (current.item.price !== price) return "changed";
      if (current.remaining < 0) return "insufficient";
      begin();
      try {
        const world = await buy(itemId);
        adopt(world);
        return result(world, itemId);
      } catch {
        return await reconcile(itemId);
      } finally {
        end();
      }
    },
    async refresh() {
      if (pending || !unresolved) return;
      const itemId = unresolved;
      begin();
      try {
        return await reconcile(itemId);
      } finally {
        end();
      }
    },
  };
}
