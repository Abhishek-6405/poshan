import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { createInstance } from "i18next";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";

const directory = import.meta.dirname;
const catalogs = Object.fromEntries(
  ["en", "hi", "mr"].map((language) => [
    language,
    JSON.parse(
      fs.readFileSync(path.join(directory, `${language}.json`), "utf8"),
    ),
  ]),
);
const placeholders = (value) =>
  [...value.matchAll(/\{\{([^}]+)\}\}/g)].map((match) => match[1]).sort();

for (const language of ["hi", "mr"]) {
  test(`${language} has every English key, nonempty copy, and matching placeholders`, () => {
    assert.deepEqual(
      Object.keys(catalogs[language]).sort(),
      Object.keys(catalogs.en).sort(),
    );
    for (const [key, value] of Object.entries(catalogs.en)) {
      assert.equal(typeof catalogs[language][key], "string", key);
      assert.ok(catalogs[language][key].trim().length, key);
      assert.deepEqual(
        placeholders(catalogs[language][key]),
        placeholders(value),
        key,
      );
    }
  });
  test(`${language} keeps quantities, decimals, percentages and units in interpolations`, async () => {
    const instance = createInstance();
    await instance.init({
      lng: language,
      keySeparator: false,
      nsSeparator: false,
      interpolation: { escapeValue: false },
      resources: { [language]: { translation: catalogs[language] } },
    });
    const text = instance.t("Saved. Your trend is {{value1}} kg.", {
      value1: 67.5,
    });
    assert.ok(text.includes("67.5 kg"));
    assert.ok(!text.includes("{{"));
    const formatted = new Intl.NumberFormat(`${language}-IN-u-nu-latn`).format(
      1234.5,
    );
    assert.equal(formatted, "1,234.5");
  });
}

test("every literal translation call has a catalog entry", () => {
  const root = path.resolve(directory, "..");
  for (const file of fs
    .readdirSync(root, { recursive: true })
    .filter((file) => /\.tsx?$/.test(file))) {
    const filename = path.join(root, file);
    const source = ts.createSourceFile(
      filename,
      fs.readFileSync(filename, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(source) === "t" &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        assert.ok(
          Object.hasOwn(catalogs.en, node.arguments[0].text),
          `${file}: ${node.arguments[0].text}`,
        );
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
});

test("screen prose and accessible display attributes use translation keys", () => {
  const root = path.resolve(directory, "..");
  const untranslated = [];
  for (const file of fs
    .readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith(".tsx") && !file.includes("legal"))) {
    const source = ts.createSourceFile(
      file,
      fs.readFileSync(path.join(root, file), "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    function visit(node) {
      if (ts.isJsxText(node) && /[A-Za-z]/.test(node.text))
        untranslated.push(`${file}: unlocalized prose ${node.text.trim()}`);
      if (
        ts.isJsxAttribute(node) &&
        [
          "title",
          "subtitle",
          "placeholder",
          "aria-label",
          "alt",
          "label",
          "hint",
        ].includes(node.name.getText(source)) &&
        node.initializer &&
        ts.isStringLiteral(node.initializer)
      ) {
        if (/[A-Za-z]/.test(node.initializer.text))
          untranslated.push(
            `${file}: unlocalized ${node.name.getText(source)} ${node.initializer.text}`,
          );
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(untranslated, []);
});

test("runtime translates templates, keeps food fallbacks and remembers language", () => {
  const filename = path.join(directory, "index.ts");
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const storage = new Map();
  const document = { documentElement: { lang: "" } };
  runInNewContext(
    compiled,
    {
      module,
      exports: module.exports,
      require: createRequire(filename),
      document,
      localStorage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
      },
    },
    { filename },
  );
  const { t, foodName, setLanguage, locale, errorMessage } = module.exports;
  const food = {
    nameEn: "English name",
    nameHi: "हिंदी नाम",
    nameMr: "मराठी नाव",
  };
  for (const [language, expected] of [
    ["HI", "हिंदी नाम"],
    ["MR", "मराठी नाव"],
  ]) {
    setLanguage(language);
    assert.equal(foodName(food), expected);
    assert.equal(
      foodName({ nameEn: "English fallback", nameHi: null, nameMr: " " }),
      "English fallback",
    );
    assert.equal(foodName(null), undefined);
    assert.equal(document.documentElement.lang, language.toLowerCase());
    assert.equal(storage.get("poshan-language"), language.toLowerCase());
    assert.equal(new Intl.NumberFormat(locale()).format(1234.5), "1,234.5");
    const explanation = t(
      "Your body likely uses about 2,100 kcal a day, so we set your starting target to 1,900 kcal. It will adjust gently as we learn from your logs.",
    );
    assert.ok(explanation.includes("2,100 kcal"));
    assert.ok(explanation.includes("1,900 kcal"));
    assert.equal(explanation.match(/kcal/g).length, 2);
    assert.ok(!explanation.includes("Your body"));
    assert.ok(!explanation.includes("It will adjust"));
    assert.ok(!errorMessage("Failed to fetch").includes("Failed to fetch"));
  }
  setLanguage("hi");
  const notice = t("Saved. Your trend is {{value1}} kg.", { value1: 67.5 });
  setLanguage("mr");
  assert.equal(
    t(notice),
    t("Saved. Your trend is {{value1}} kg.", { value1: 67.5 }),
  );
  setLanguage("en");
  assert.equal(t(notice), "Saved. Your trend is 67.5 kg.");
});
