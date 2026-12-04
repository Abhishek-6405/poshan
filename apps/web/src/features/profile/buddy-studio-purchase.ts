import { BuddySettingsSchema, type BuddySettings, type Companion, type WorldState } from "@poshan/shared";
import { studioItems } from "./buddy-studio-catalog.ts";
import { sameBuddy } from "./buddy-studio-selection.ts";

export type OutfitQuote = { itemId: string; price: number };
export type PurchaseStatus = "idle" | "pending" | "uncertain";
export type PurchaseFeedback = "owned" | "insufficient" | "unavailable" | "changed" | "failed" | "uncertain" |
  "equipped" | "unequipped" | "equipment-unconfirmed" | "buddy-saved" | "buddy-unconfirmed";
type Mutation = ({ kind: "buy" } & OutfitQuote) | { kind: "equip"; itemId: string; equipped: boolean };
type BuddyMutation = { kind: "buddy"; settings: BuddySettings };
type BuddyApi = {
  current: () => BuddySettings | null;
  save: (settings: BuddySettings) => Promise<Companion>;
  read: () => Promise<Companion | null>;
  adopt: (companion: Companion | null) => void;
};
export type OutfitPurchase = {
  status: PurchaseStatus;
  submit: (quote: OutfitQuote) => Promise<PurchaseFeedback | undefined>;
  equip: (itemId: string, equipped: boolean) => Promise<PurchaseFeedback | undefined>;
  saveBuddy: (settings: BuddySettings) => Promise<PurchaseFeedback | undefined>;
  refresh: () => Promise<PurchaseFeedback | undefined>;
};

export function outfitQuote(world: WorldState | null, itemId: string) {
  const item = studioItems(world, false).items.find((entry) => entry.id === itemId);
  const balance = world?.balance;
  if (!item || !Number.isFinite(balance) || balance === undefined || !Number.isFinite(item.price) || item.price < 0) return;
  return { item, balance, remaining: balance - item.price };
}

export function createOutfitPurchase({
  snapshot, adopt, buy, equip, read, status, onConfirmed, buddy,
}: {
  snapshot: () => WorldState | null;
  adopt: (world: WorldState) => void;
  buy: (itemId: string) => Promise<WorldState>;
  equip: (itemId: string, equipped: boolean) => Promise<WorldState>;
  read: () => Promise<WorldState>;
  status: (status: PurchaseStatus) => void;
  onConfirmed?: (result: "owned" | "equipped" | "unequipped" | "buddy-saved") => void;
  buddy?: BuddyApi;
}): Omit<OutfitPurchase, "status"> {
  let pending = false;
  let unresolved: Mutation | BuddyMutation | undefined;

  function result(world: WorldState, mutation: Mutation): PurchaseFeedback {
    if (mutation.kind === "equip") {
      const item = studioItems(world, false).items.find(({ id }) => id === mutation.itemId);
      if (!item?.owned) return "unavailable";
      if (item.equipped !== mutation.equipped) return "equipment-unconfirmed";
      const feedback = mutation.equipped ? "equipped" : "unequipped";
      onConfirmed?.(feedback);
      return feedback;
    }
    const current = outfitQuote(world, mutation.itemId);
    if (current?.item.owned) {
      onConfirmed?.("owned");
      return "owned";
    }
    if (!current) return "unavailable";
    return current.remaining < 0 ? "insufficient" : "failed";
  }

  function buddyResult(companion: Companion | null, mutation: BuddyMutation): PurchaseFeedback {
    buddy?.adopt(companion);
    if (!sameBuddy(companion, mutation.settings)) return "buddy-unconfirmed";
    onConfirmed?.("buddy-saved");
    return "buddy-saved";
  }

  async function reconcile(mutation: Mutation | BuddyMutation): Promise<PurchaseFeedback> {
    try {
      if (mutation.kind === "buddy" && buddy) {
        const companion = await buddy.read();
        unresolved = undefined;
        return buddyResult(companion, mutation);
      }
      if (mutation.kind === "buddy") return "buddy-unconfirmed";
      const world = await read();
      adopt(world);
      unresolved = undefined;
      return result(world, mutation);
    } catch {
      unresolved = mutation;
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

  async function mutate(mutation: Mutation): Promise<PurchaseFeedback | undefined> {
    if (pending || unresolved) return;
    const { itemId } = mutation;
    const world = snapshot();
    if (mutation.kind === "buy") {
      const current = outfitQuote(world, itemId);
      if (!current) return "unavailable";
      if (current.item.owned) return "owned";
      if (current.item.price !== mutation.price) return "changed";
      if (current.remaining < 0) return "insufficient";
    } else {
      const item = studioItems(world, false).items.find(({ id }) => id === itemId);
      if (!item?.owned) return "unavailable";
      if (item.equipped === mutation.equipped) return;
    }
    begin();
    try {
      const next = await (mutation.kind === "buy" ? buy(itemId) : equip(itemId, mutation.equipped));
      adopt(next);
      return result(next, mutation);
    } catch {
      return await reconcile(mutation);
    } finally {
      end();
    }
  }

  return {
    submit: (quote) => mutate({ kind: "buy", ...quote }),
    equip: (itemId, equipped) => mutate({ kind: "equip", itemId, equipped }),
    async saveBuddy(settings) {
      if (pending || unresolved || !buddy) return;
      const parsed = BuddySettingsSchema.safeParse(settings);
      if (!parsed.success || sameBuddy(buddy.current(), parsed.data)) return;
      const mutation: BuddyMutation = { kind: "buddy", settings: parsed.data };
      begin();
      try {
        return buddyResult(await buddy.save(mutation.settings), mutation);
      } catch {
        return await reconcile(mutation);
      } finally {
        end();
      }
    },
    async refresh() {
      if (pending || !unresolved) return;
      const mutation = unresolved;
      begin();
      try {
        return await reconcile(mutation);
      } finally {
        end();
      }
    },
  };
}
