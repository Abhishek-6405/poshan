import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { registerHooks } from "node:module";
import { localDateOf } from "@poshan/shared";
import { createDaySummaryGate } from "../today/diary.ts";

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith("/lib/meal-write.ts")) {
      const stub = specifier === "./api.ts" ? "export const useAuthStore = { subscribe() {} };" :
        specifier === "../i18n/index.ts" ? "export const locale = () => 'en', t = key => key, useLocale = () => {};" : null;
      if (stub) return { url: "data:text/javascript," + encodeURIComponent(stub), shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { createMealWrites, MealWriteError, mealWriteStale } = await import("../../lib/meal-write.ts");
hook.deregister();

const loggingDay = "2026-12-09";
const timezone = "Asia/Kolkata";
const now = new Date("2026-12-10T06:00:00Z");

// Exercise the actual submit handlers with mocked component state and network.
function handlers(file, component, names, context) {
  const source = ts.createSourceFile(file, readFileSync(new URL(file, import.meta.url), "utf8"),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const scope = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === component);
  assert.ok(scope?.body, component);
  const functions = names.map((name) => {
    const fn = scope.body.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
    assert.ok(fn, name);
    return fn.getText(source);
  });
  const { outputText } = ts.transpileModule(`${functions.join("\n")}\n({${names.join(",")}})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  return runInNewContext(outputText, context);
}

function fixture(keyed = false) {
  const operations = createMealWrites({
    enabled: keyed, auth: () => ({ account: "test-account", authenticated: true }),
  });
  const writes = [];
  const options = [];
  const rewards = [];
  const returnedDay = { date: loggingDay, timezone, totals: { energyKcal: 180 } };
  const summaries = createDaySummaryGate();
  const dateKey = `${timezone}|${loggingDay}`;
  const totals = [];
  summaries.select(dateKey);
  const noop = () => {};
  const fail = (error) => { if (error) assert.fail(error); };
  const write = async (body, keyedOptions) => {
    writes.push(body);
    options.push(keyedOptions);
    return { day: returnedDay, meal: null, ...(keyed && { idempotencyStatus: "replayed" }) };
  };
  return { writes, options, rewards, totals, returnedDay, context: {
    loggingDay, timezone, targetDay: loggingDay, mealType: "BREAKFAST",
    mealWrite: (body, date, zone, call, options) => operations.write(body, date, zone, call, { ...options, now }),
    capture: () => () => true, MealWriteError, mealWriteStale,
    api: { createMeal: write, logMealAgain: write },
    summaries, dateKey, setDaySummary: (day) => totals.push(day),
    refreshTotals: () => assert.fail("Expected authoritative day without a refresh"),
    announceRewards: (value) => rewards.push(value),
    cheer: () => "", t: (key) => key, errorText: (err) => err.message,
    setDetailError: fail, setSelectNotice: fail, setError: fail,
    setAdding: noop, setLoggingSelection: noop, setSelection: noop, setSelected: noop,
    setSelectedRecipe: noop, afterLogged: noop, setBusy: noop,
  } };
}

test("Food Search default portion, detail and multi-select write once to the selected historical day", async () => {
  const state = fixture();
  const food = { id: "food", defaultUnit: { name: "g" } };
  const { addDefault, addFoodToLog, logSelection } = handlers("./FoodSearchPage.tsx", "FoodSearchPage",
    ["writeMeal", "addDefault", "addFoodToLog", "logSelection"], {
      ...state.context, adding: false, loggingSelection: false, defaultQuantityFor: () => 100,
      selection: new Map([["food", { foodId: food.id, quantity: 50, unitName: "g" }]]),
    });
  await addDefault(food);
  await addDefault(food, { quantity: 75, unitName: "g" });
  await addFoodToLog({ food, quantity: 120, unitName: "g", mealType: "LUNCH" }, () => true);
  await logSelection();
  assert.deepEqual(state.writes.map((body) => body.items[0].quantity), [100, 75, 120, 50]);
  assert.deepEqual(state.writes.map((body) => body.mealType), ["BREAKFAST", "BREAKFAST", "LUNCH", "BREAKFAST"]);
  for (const write of state.writes) assert.equal(localDateOf(new Date(write.loggedAt), timezone), loggingDay);
  assert.deepEqual(state.totals, Array(4).fill(state.returnedDay));
  assert.deepEqual(state.rewards, Array(4).fill(undefined));
});

test("historical logger handlers forward keyed options and suppress deleted-replay reward feedback", async () => {
  const state = fixture(true);
  const noop = () => {};
  const chosen = [
    { suggestion: { food: { id: "food" } }, food: { id: "food" }, quantityText: "2", unitName: "piece" },
  ];
  const foodSearch = handlers("./FoodSearchPage.tsx", "FoodSearchPage", ["writeMeal"], state.context);
  await assert.rejects(foodSearch.writeMeal({ mealType: "LUNCH", items: [] }), { kind: "stale" });
  const recipes = handlers("../recipes/RecipesPages.tsx", "RecipesListPage", ["log"], {
    ...state.context, setLogging: noop,
  });
  await recipes.log({ mealType: "LUNCH", items: [{ recipeId: "recipe", servings: 2 }] }, () => true);
  const text = handlers("../today/TextLogBox.tsx", "TextLogBox", ["confirm"], {
    ...state.context, createMeal: undefined, chosen, setRows: noop, setText: noop, onLogged: noop,
  });
  await text.confirm();
  const photo = handlers("../ai/PhotoLogPage.tsx", "PhotoLogPage", ["confirm"], {
    ...state.context, chosen, unresolvedIncluded: false, busy: false, logged: false, hasCookedItems: false,
    setLogged: noop, successTimer: {}, loggingContext: { current: 0 }, window: { setTimeout: noop }, reduceMotion: true,
  });
  await photo.confirm();
  const recent = handlers("../today/TodayPage.tsx", "RecentView", ["logAgain"], {
    ...state.context, currentMealType: () => "BREAKFAST", setBusyId: noop,
  });
  await recent.logAgain({ id: "saved", items: [{ name: "Food" }] });
  assert.equal(state.writes.length, 5);
  assert.ok(state.options.every(option => option?.intendedDay === loggingDay));
  assert.equal(new Set(state.options.map(option => option.idempotencyKey)).size, 5);
  for (const body of state.writes) assert.equal(localDateOf(new Date(body.loggedAt), timezone), loggingDay);
  assert.deepEqual(state.rewards, []);
});

test("Quick Add and both recipe modes share the dated Food Search completion path", async () => {
  const state = fixture();
  const { writeMeal, logRecipe } = handlers("./FoodSearchPage.tsx", "FoodSearchPage",
    ["writeMeal", "logRecipe"], state.context);
  const noop = () => {};
  const { submit } = handlers("./FoodEntryForms.tsx", "QuickAddForm", ["submit"], {
    ...state.context, createMeal: writeMeal, canSubmit: true, busy: false, name: "Snack",
    parsed: { energyKcal: 180 }, setName: noop, setValues: noop, onLogged: noop,
  });
  await submit({ preventDefault: noop });
  for (const explode of [false, true]) {
    const { log } = handlers("./RecipeLogSheet.tsx", "RecipeLogSheet", ["log"], {
      ...state.context, valid: true, saving: false, setSaving: noop, onLog: logRecipe,
      explode, exploded: { items: [{ foodId: "ingredient", quantity: 2, unitName: "piece" }] },
      recipe: { id: "recipe" }, servings: 1.5,
    });
    await log();
  }
  assert.equal(state.writes.length, 3);
  assert.equal(state.writes[0].items[0].quickAdd, true);
  assert.equal(state.writes[1].items[0].servings, 1.5);
  assert.equal(state.writes[2].items[0].quantity, 2);
  assert.deepEqual(state.totals, Array(3).fill(state.returnedDay));
  for (const write of state.writes) assert.equal(localDateOf(new Date(write.loggedAt), timezone), loggingDay);
});

test("standalone recipes, Describe, photo and historical Recent Log again submit the pinned date", async () => {
  const state = fixture();
  const noop = () => {};
  const chosen = [{ suggestion: { food: { id: "food" } }, food: { id: "food" }, quantityText: "2", unitName: "piece" }];
  const recipes = handlers("../recipes/RecipesPages.tsx", "RecipesListPage", ["log"], { ...state.context, setLogging: noop });
  await recipes.log({ mealType: "LUNCH", items: [{ recipeId: "recipe", servings: 2 }] }, () => true);
  const text = handlers("../today/TextLogBox.tsx", "TextLogBox", ["confirm"], {
    ...state.context, createMeal: undefined, chosen, setRows: noop, setText: noop, onLogged: noop,
  });
  await text.confirm();
  const photo = handlers("../ai/PhotoLogPage.tsx", "PhotoLogPage", ["confirm"], {
    ...state.context, chosen, unresolvedIncluded: false, busy: false, logged: false, hasCookedItems: false,
    setLogged: noop, successTimer: {}, loggingContext: { current: 0 }, window: { setTimeout: noop }, reduceMotion: true,
  });
  await photo.confirm();
  const recent = handlers("../today/TodayPage.tsx", "RecentView", ["logAgain"], {
    ...state.context, currentMealType: () => "BREAKFAST", setBusyId: noop,
  });
  await recent.logAgain({ id: "saved", items: [{ name: "Food" }] });
  assert.equal(state.writes.length, 4);
  assert.equal(state.writes[3].sourceMealLogId, "saved");
  for (const write of state.writes) assert.equal(localDateOf(new Date(write.loggedAt), timezone), loggingDay);
  assert.deepEqual(state.rewards, Array(4).fill(undefined));
});

test("invalid dates prevent writes and a mismatched response is reported without replay", async () => {
  const operations = createMealWrites();
  let calls = 0;
  const write = async () => { calls += 1; return { day: { date: "2026-12-10" } }; };
  await assert.rejects(operations.write({}, "", timezone, write, { now }), /valid logging date/);
  assert.equal(calls, 0);
  await assert.rejects(operations.write({}, loggingDay, timezone, write, { now }), { kind: "ambiguous" });
  assert.equal(calls, 1);
  operations.acknowledge(operations.get().id, loggingDay);
  await operations.write({}, null, timezone, async (body) => {
    assert.equal(Object.hasOwn(body, "loggedAt"), false);
    return { day: { date: "2026-12-10" } };
  }, { now });
});

test("diary day controls and logger tab changes preserve other query fields", () => {
  const updates = [];
  const setParams = (params, options) => updates.push([params.toString(), options.replace]);
  const diary = handlers("../today/TodayPage.tsx", "TodayPage", ["setDate"], {
    params: new URLSearchParams("source=history&date=2026-12-10"), URLSearchParams, setParams,
  });
  diary.setDate("2026-12-09");
  diary.setDate("2026-10-01");
  const logger = handlers("./FoodSearchPage.tsx", "FoodSearchPage", ["openTab"], {
    params: new URLSearchParams("date=2026-10-01&tab=search&source=history"), URLSearchParams, setParams,
  });
  logger.openTab("quick");
  logger.openTab("describe");
  assert.deepEqual(updates, [
    ["source=history&date=2026-12-09", true],
    ["source=history&date=2026-10-01", true],
    ["date=2026-10-01&tab=quick&source=history", true],
    ["date=2026-10-01&tab=describe&source=history", true],
  ]);
});

test("Food Detail and Quick Add handlers share the synchronous write guard", async () => {
  const state = fixture();
  let finish;
  const deferred = new Promise(resolve => { finish = resolve; });
  let calls = 0;
  state.context.api.createMeal = () => { calls += 1; return deferred; };
  const noop = () => {};
  const errors = [];
  const context = { ...state.context, Error, setError: (error) => { if (error) errors.push(error); }, errorMessage: (error) => error };
  const { writeMeal, addFoodToLog } = handlers("./FoodSearchPage.tsx", "FoodSearchPage", ["writeMeal", "addFoodToLog"], context);
  const detail = handlers("./FoodDetailSheet.tsx", "FoodDetailSheet", ["log"], {
    ...context, onAddToLog: addFoodToLog, portion: true, food: { id: "food" },
    quantity: 1, unit: { name: "piece" }, meal: "LUNCH",
  });
  const quick = handlers("./FoodEntryForms.tsx", "QuickAddForm", ["submit"], {
    ...context, createMeal: writeMeal, canSubmit: true, name: "Snack",
    parsed: { energyKcal: 180 }, setName: noop, setValues: noop, onLogged: noop,
  });
  const first = detail.log();
  await Promise.all([detail.log(), quick.submit({ preventDefault: noop }), quick.submit({ preventDefault: noop })]);
  assert.equal(calls, 1);
  assert.equal(errors.length, 3);
  assert.ok(errors.every(error => error === "A meal is being saved."));
  finish({ day: state.returnedDay, rewards: { xpGained: 10 } });
  await first;
  assert.equal(state.rewards.length, 1);
});
