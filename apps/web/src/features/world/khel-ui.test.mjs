import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

async function loadSource(file) {
  const source = await readFile(new URL(file, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  return import(
    `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
  );
}

test("sound defaults off and remembers ON/OFF without requiring storage access", async (context) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  context.after(() =>
    previous
      ? Object.defineProperty(globalThis, "localStorage", previous)
      : delete globalThis.localStorage,
  );
  const values = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  });
  const feedback = await loadSource("./game-feedback.ts");
  assert.equal(feedback.readGameSoundPreference(), false);
  feedback.saveGameSoundPreference(true);
  assert.equal(feedback.readGameSoundPreference(), true);
  feedback.saveGameSoundPreference(false);
  assert.equal(feedback.readGameSoundPreference(), false);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get() {
      throw new Error("Storage unavailable");
    },
  });
  assert.equal(feedback.readGameSoundPreference(), false);
  assert.doesNotThrow(() => feedback.saveGameSoundPreference(true));
});

test("biryani stays a grain even with paneer and goes to the thali centre", async () => {
  const layout = await loadSource("./khel-layout.ts");
  const grain = { id: "grain", name: "Paneer biryani", vegetable: false };
  assert.equal(layout.gameCategory(grain), "Grains");
  assert.deepEqual(layout.thaliSlot(grain, [grain]), {
    left: "42%",
    top: "55%",
  });
  assert.equal(
    layout.gameCategory({ name: "Paneer curry", vegetable: false }),
    "Protein",
  );
  const foods = [
    { id: "rice", name: "Rice", vegetable: false },
    { id: "dal", name: "Dal tadka", vegetable: false },
    { id: "veg", name: "Bhindi sabzi", vegetable: true },
    { id: "curd", name: "Curd", vegetable: false },
    { id: "sweet", name: "Kheer", vegetable: false },
  ];
  const bowls = foods
    .slice(1)
    .map((food) => JSON.stringify(layout.thaliSlot(food, foods)));
  assert.equal(new Set(bowls).size, bowls.length);
  const slots = foods.slice(1).map((food) => layout.thaliSlot(food, foods));
  assert.ok(
    slots.every((slot, index) =>
      slots.every(
        (other, otherIndex) =>
          index === otherIndex ||
          Math.abs(parseFloat(slot.left) - parseFloat(other.left)) +
            Math.abs(parseFloat(slot.top) - parseFloat(other.top)) >
            14,
      ),
    ),
  );
  const paratha = { id: "bread", name: "Onion paratha", vegetable: false };
  assert.deepEqual(layout.thaliSlot(paratha, [paratha]), {
    left: "42%",
    top: "55%",
  });
});

test("Khel language keys are unique and nutrient labels are localized", async () => {
  for (const language of ["en", "hi", "mr"]) {
    const source = await readFile(
      new URL(`../../i18n/${language}.json`, import.meta.url),
      "utf8",
    );
    const ast = ts.parseJsonText(`${language}.json`, source);
    const keys = ast.statements[0].expression.properties.map(
      (property) => property.name.text,
    );
    for (const key of ["Which has more calories?", "Which has more protein?"])
      assert.equal(keys.filter((value) => value === key).length, 1);
    const catalog = JSON.parse(source);
    if (language !== "en")
      for (const key of [
        "Which has more calories?",
        "Which has more protein?",
        "Protein",
        "Carbs",
        "Thali protein",
        " coins earned",
      ])
        assert.ok(!/\b(calories|protein|carbs|coins)\b/i.test(catalog[key]));
  }
});
