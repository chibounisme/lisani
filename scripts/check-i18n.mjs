import assert from "node:assert/strict";
import { globSync, readdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { parse, TYPE } from "@formatjs/icu-messageformat-parser";
import { checkSource } from "./check-ui-copy.mjs";

const root = "src/i18n/locales";
const languages = readdirSync(root, { withFileTypes: true })
  .filter((item) => item.isDirectory())
  .map((item) => item.name);

function validateText(text, path, language) {
  assert(text.trim(), `${path} is empty`);
  assert(!/[\u202a-\u202e]/u.test(text), `${path} contains a bidi override or embedding`);
  let depth = 0;
  for (const character of text) {
    if (/[\u2066-\u2068]/u.test(character)) depth++;
    if (character === "\u2069") depth--;
    assert(depth >= 0, `${path} closes an unopened bidi isolate`);
  }
  assert.equal(depth, 0, `${path} has an unclosed bidi isolate`);

  const args = new Map();
  function visit(nodes) {
    for (const node of nodes) {
      if (node.type === TYPE.literal || node.type === TYPE.pound) continue;
      const name = node.value;
      if (node.type === TYPE.plural) {
        const rules = new Intl.PluralRules(language, { type: node.pluralType });
        for (const category of rules.resolvedOptions().pluralCategories)
          assert(Object.hasOwn(node.options, category), `${path} needs plural form ${category}`);
      }
      const kind =
        node.type === TYPE.select
          ? Object.keys(node.options).sort().join("|")
          : node.type === TYPE.plural
            ? "number"
            : TYPE[node.type];
      if (args.has(name))
        assert.equal(kind, args.get(name), `${path} has inconsistent uses of ${name}`);
      args.set(name, kind);
      if (node.options) for (const option of Object.values(node.options)) visit(option.value);
    }
  }
  try {
    visit(parse(text, { ignoreTag: true }));
  } catch (error) {
    throw new Error(`${path} has invalid ICU syntax or arguments`, { cause: error });
  }
  return Object.fromEntries(args);
}

function readCatalog(language) {
  const entries = new Map();
  function collect(value, key) {
    const path = `${language}/${key}`;
    if (typeof value === "string") {
      entries.set(key, validateText(value, path, language));
      return;
    }
    assert(
      value && typeof value === "object" && !Array.isArray(value),
      `${path} must be a string or group`,
    );
    assert(Object.keys(value).length, `${path} is an empty group`);
    for (const [name, child] of Object.entries(value)) {
      assert(!name.includes("."), `${path} has a dotted key`);
      collect(child, `${key}.${name}`);
    }
  }
  for (const file of globSync(`${root}/${language}/*.json`))
    collect(JSON.parse(readFileSync(file, "utf8")), basename(file, ".json"));
  return entries;
}

const source = readCatalog("en");
assert(source.size > 0 && languages.includes("ar"), "English and Arabic catalogs are required");
for (const language of languages) {
  if (language === "en") continue;
  const target = readCatalog(language);
  for (const key of new Set([...source.keys(), ...target.keys()])) {
    assert(source.has(key), `Unmatched ${language}/${key}`);
    assert(target.has(key), `Missing ${language}/${key}`);
    assert.deepEqual(
      target.get(key),
      source.get(key),
      `Mismatched arguments in ${language}/${key}`,
    );
  }
}
checkSource(source);
console.log(`${source.size} messages verified in ${languages.sort().join(", ")}.`);
