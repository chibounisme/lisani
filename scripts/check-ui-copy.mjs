import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { parseSync } from "vite";

const labels = new Set([
  "alt",
  "aria-description",
  "aria-label",
  "aria-valuetext",
  "caption",
  "description",
  "hint",
  "label",
  "placeholder",
  "subtitle",
  "title",
  "tooltip",
]);

function checkMessages(file, text) {
  function check(node) {
    if (!node) return;
    if (node.type === "ConditionalExpression") {
      check(node.consequent);
      check(node.alternate);
    } else if (node.type === "LogicalExpression") {
      check(node.right);
    } else if (node.type === "JSXExpressionContainer") {
      check(node.expression);
    } else if (node.type === "TemplateLiteral") {
      for (const part of node.quasis) check(part);
    } else {
      const value = node.type === "TemplateElement" ? node.value.cooked : node.value;
      if (typeof value !== "string" || !/\p{L}/u.test(value)) return;
      const line = text.slice(0, node.start).split("\n").length;
      assert.fail(`${file}:${line} move visible text to src/i18n/locales`);
    }
  }

  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (node.type === "Literal" || node.type === "TemplateElement") {
      const value = node.type === "Literal" ? node.value : node.value.cooked;
      if (typeof value === "string" && /\p{Script=Arabic}/u.test(value)) check(node);
    }
    if (node.type === "VariableDeclarator" && node.init?.type === "ObjectExpression")
      assert(!["en", "ar"].includes(node.id.name), `${file} contains an inline language catalog`);
    if (node.type === "ImportDeclaration" && node.source.value.endsWith(".json"))
      assert(
        node.attributes?.some((attr) => attr.key.name === "type" && attr.value.value === "json"),
        `${file} needs a JSON import attribute for the Node test runner`,
      );
    if (node.type === "JSXAttribute" && labels.has(node.name.name)) check(node.value);
    if (node.type === "JSXElement" || node.type === "JSXFragment") {
      for (const child of node.children) check(child);
    }
    for (const value of Object.values(node)) visit(value);
  }
  visit(parseSync(file, text).program);
}

export function checkSource(catalog) {
  const errors = new Set();
  for (const file of globSync(["src/**/*.{tsx,ts}", "src-tauri/src/**/*.rs", "tests/**/*.ts"])) {
    if (file.endsWith(".test.ts")) continue;
    const text = readFileSync(file, "utf8");
    if (file.startsWith("src/")) checkMessages(file, text);
    for (const [, literal, code] of text.matchAll(/"error\.([\w-]+)"|errorCode\("([\w-]+)"\)/g)) {
      const key = `errors.${literal ?? code}`;
      assert(catalog.has(key), `${file} references unknown ${key}`);
      if (!file.startsWith("tests/") && !file.includes("/tests/") && !file.endsWith("/tests.rs"))
        errors.add(key);
    }
  }
  const unused = [...catalog.keys()].filter((key) => key.startsWith("errors.") && !errors.has(key));
  assert(!unused.length, `No application references for ${unused.join(", ")}`);
}
