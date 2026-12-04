import assert from "node:assert/strict";
import test from "node:test";
import { BuddyTypeSchema, defaultBuddyName } from "@poshan/shared";
import { getBuddyModel } from "./buddy-models.ts";
import { createOutfitPurchase } from "./buddy-studio-purchase.ts";
import { buddyDraftPayload, selectBuddyDraft } from "./buddy-studio-selection.ts";

const confirmed = Object.freeze({ buddyType: "SANTRA", buddyName: "Sunny", name: "Sunny", xp: 275, stage: 3, mood: "happy" });
const outfit = Object.freeze({ id: "de639650-fd60-42f5-ae7e-35eec59265de", code: "green-kurta", slot: "outfit",
  price: 127, owned: true, equipped: true });
const world = Object.freeze({ balance: 41, shop: Object.freeze([outfit]) });

function setup({ save = async (draft) => ({ ...confirmed, ...draft }), read = async () => confirmed, buy, equip } = {}) {
  let companion = confirmed;
  const calls = [];
  const states = [];
  const coordinator = createOutfitPurchase({
    snapshot: () => world,
    adopt: () => assert.fail("Buddy save must leave the world snapshot untouched"),
    buy: buy ?? (() => assert.fail("Unexpected purchase")),
    equip: equip ?? (() => assert.fail("Unexpected equipment request")),
    read: () => assert.fail("Buddy reconciliation must use the companion read"),
    status: (state) => states.push(state),
    buddy: {
      current: () => companion,
      save: (draft) => { calls.push(draft); return save(draft); },
      read: () => { calls.push("GET /me"); return read(); },
      adopt: (next) => { companion = next; },
    },
  });
  return { coordinator, calls, states, companion: () => companion };
}

test("all eight buddy types have drafts with shared default names and no preview mutation", () => {
  const state = setup();
  const types = ["MANGO", "KELA", "CHIKOO", "AMROOD", "JAMUN", "NARIYAL", "SANTRA", "ANAAR"];
  assert.deepEqual(BuddyTypeSchema.options, types);
  for (const buddyType of types) {
    const draft = selectBuddyDraft(confirmed, confirmed, buddyType);
    assert.equal(draft.buddyType, buddyType);
    assert.equal(draft.buddyName, buddyType === confirmed.buddyType ? confirmed.buddyName : defaultBuddyName(buddyType));
    assert.equal(buddyDraftPayload(draft, confirmed).valid, true);
    if (buddyType !== "SANTRA") assert.equal(getBuddyModel(buddyType), undefined);
  }
  assert.deepEqual(state.calls, []);
  assert.equal(state.companion(), confirmed);
});

test("confirmed values are clean; name edits persist for the same choice and use shared trim and limits", () => {
  assert.equal(buddyDraftPayload(confirmed, confirmed).changes, false);
  const draft = { buddyType: "MANGO", buddyName: "  Pickle  " };
  assert.equal(selectBuddyDraft(draft, confirmed, "MANGO"), draft);
  assert.deepEqual(buddyDraftPayload(draft, confirmed).payload, { buddyType: "MANGO", buddyName: "Pickle" });
  for (const buddyName of [" ", "a".repeat(41)]) {
    assert.equal(buddyDraftPayload({ ...draft, buddyName }, confirmed).valid, false);
  }
  assert.equal(buddyDraftPayload({ ...draft, buddyType: "unknown" }, confirmed).valid, false);
  assert.equal(selectBuddyDraft(draft, confirmed, "SANTRA"), confirmed);
});

test("name-only save submits the normalized payload and adopts the authoritative companion", async () => {
  const server = { ...confirmed, buddyName: "Citrus" };
  const state = setup({ save: async () => server });
  const model = getBuddyModel(confirmed.buddyType);
  assert.equal(await state.coordinator.saveBuddy({ ...confirmed, buddyName: " Citrus " }), "buddy-saved");
  assert.deepEqual(state.calls, [{ buddyType: "SANTRA", buddyName: "Citrus" }]);
  assert.equal(state.companion(), server);
  assert.equal(state.companion().xp, 275);
  assert.equal(state.companion().stage, 3);
  assert.equal(world.balance, 41);
  assert.equal(world.shop[0].equipped, true);
  assert.equal(getBuddyModel(state.companion().buddyType), model);
});

test("pending save blocks duplicate saves and equipment; it completes at profile scope after draft discard", async () => {
  const response = Promise.withResolvers();
  const state = setup({ save: () => response.promise });
  const submitted = selectBuddyDraft(confirmed, confirmed, "KELA");
  const pending = state.coordinator.saveBuddy(submitted);
  const newerDraft = selectBuddyDraft(submitted, confirmed, "JAMUN");
  assert.equal(state.companion(), confirmed);
  assert.equal(await state.coordinator.saveBuddy(newerDraft), undefined);
  assert.equal(await state.coordinator.equip(outfit.id, false), undefined);
  response.resolve({ ...confirmed, ...submitted });
  assert.equal(await pending, "buddy-saved");
  assert.equal(state.companion().buddyType, "KELA");
  assert.equal(newerDraft.buddyType, "JAMUN");
  assert.deepEqual(state.states, ["pending", "idle"]);
  assert.deepEqual(state.calls, [submitted]);
});

test("an unconfirmed save retains the server's existing companion and sends no automatic retry", async () => {
  const state = setup({ save: async () => { throw new Error("network"); } });
  assert.equal(await state.coordinator.saveBuddy({ ...confirmed, buddyName: "" }), undefined);
  assert.equal(await state.coordinator.saveBuddy({ ...confirmed, buddyName: "  Sunny  " }), undefined);
  const draft = { buddyType: "ANAAR", buddyName: "Ruby" };
  assert.equal(await state.coordinator.saveBuddy(draft), "buddy-unconfirmed");
  assert.equal(state.companion(), confirmed);
  assert.deepEqual(state.calls, [draft, "GET /me"]);
});

test("an uncertain save blocks other mutations until a refresh reconciles the returned companion", async () => {
  let online = false;
  const draft = { buddyType: "AMROOD", buddyName: "Pearl" };
  const server = { ...confirmed, ...draft };
  const state = setup({
    save: async () => { throw new Error("network"); },
    read: async () => { if (!online) throw new Error("offline"); return server; },
  });
  assert.equal(await state.coordinator.saveBuddy(draft), "uncertain");
  assert.equal(await state.coordinator.submit({ itemId: outfit.id, price: outfit.price }), undefined);
  assert.equal(state.companion(), confirmed);
  online = true;
  assert.equal(await state.coordinator.refresh(), "buddy-saved");
  assert.equal(state.companion(), server);
  assert.deepEqual(state.calls, [draft, "GET /me", "GET /me"]);
});
