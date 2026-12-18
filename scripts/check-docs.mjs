import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";
import { basename, dirname, relative, resolve, sep } from "node:path";

const read = (file) => readFileSync(file, "utf8");
const pkg = JSON.parse(read("package.json"));
const docs = globSync(
  ["**/*.{md,mdc}", "**/.*/**/*.{md,mdc}", "**/.cursorrules", "**/.windsurfrules", "**/.rules"],
  {
    exclude: [
      ".git",
      ".local",
      "node_modules",
      "dist",
      "src-tauri/target",
      "src-tauri/gen",
      "test-results",
      "playwright-report",
      "coverage",
      "releases",
      "recordings",
      "transcripts",
      "private",
    ],
  },
).map((file) => file.split(sep).join("/"));

// The hook checks an exported index without .git. Only the caller knows which files were staged.
const changed = process.argv.includes("--staged")
  ? read(0)
  : existsSync(".git")
    ? execFileSync("git", ["diff", "--name-only", "-z", "HEAD", "--"], { encoding: "utf8" })
    : "";
const paths = new Set(changed.split("\0").filter(Boolean));
const affected = new Set();
const references = new Map();
const missingLabels = new Set();
const speakerGuides = new Set([
  "README.md",
  "docs/product.md",
  "docs/voice-providers.md",
  "docs/release-notes.md",
]);
const interfaceSource = globSync("src/**/*.{ts,tsx}")
  .filter((file) => !file.endsWith(".test.ts"))
  .map(read)
  .join("\n")
  .replace(/\s+/g, " ");

function visibleText(text) {
  return text.replace(/<!--[\s\S]*?-->|^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1\s*$/gm, "");
}

function anchors(path) {
  const headings = visibleText(read(path)).matchAll(/^#+ (.+)$/gm);
  return Array.from(headings, (m) =>
    m[1]
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-"),
  );
}

function checkSkill(file, content) {
  const header = content.match(/^---\r?\n([\s\S]*?)^---\r?$/m);
  assert.ok(header?.index === 0, `${file} needs opening YAML frontmatter`);
  const fields = new Map();
  for (const [, key, value] of header[1].matchAll(/^(name|description):[ \t]*(.*)$/gm)) {
    assert.ok(!fields.has(key), `${file} repeats ${key}`);
    fields.set(key, value.trim());
  }
  const name = basename(dirname(file));
  assert.equal(fields.get("name"), name, `${file} needs name: ${name}`);
  assert.ok(
    name.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name),
    `${file} needs a lowercase skill name of up to 64 characters with single hyphens between words`,
  );
  const description = fields.get("description");
  assert.ok(
    description &&
      !description.startsWith("#") &&
      /\p{L}/u.test(description) &&
      [...description].length <= 1024,
    `${file} needs a one-line description of up to 1024 characters`,
  );
  assert.ok(
    visibleText(content.slice(header[0].length)).trim(),
    `${file} needs instructions after the header`,
  );
}

function checkLabels(file, content) {
  for (const [, trail] of visibleText(content).matchAll(/\*\*([^*\n]+)\*\*/g)) {
    for (const label of trail.split(" → ")) {
      const wording = new RegExp(
        `(?<![\\p{L}\\p{N}])${RegExp.escape(label)}(?![\\p{L}\\p{N}])`,
        "u",
      );
      if (!wording.test(interfaceSource)) missingLabels.add(`${file} mentions “${label}”`);
    }
  }
}

function checkLinks(file, content) {
  const links = new Set();
  references.set(file, links);
  const visible = visibleText(content).replace(/`[^`\n]*`/g, "");
  let count = 0;
  // A linked badge has two targets. Only the outer link can lead readers to another guide.
  for (const match of visible.matchAll(/\]\(([^)\s]+)\)/g)) {
    const href = match[1];
    if (href.startsWith("https://")) continue;
    const [path, anchor] = href.split("#");
    const target = path ? resolve(dirname(file), path) : resolve(file);
    assert.ok(existsSync(target), `${file} links to missing ${href}`);
    if (anchor)
      assert.ok(anchors(target).includes(anchor), `${file} links to missing section ${href}`);
    const name = relative(".", target).split(sep).join("/");
    if (name !== file && paths.has(name)) affected.add(file);
    if (!/!\[[^\]\n]*$/.test(visible.slice(0, match.index))) links.add(name);
    count++;
  }
  return count;
}

let links = 0;
for (const file of docs) {
  const content = read(file);
  const prose = content.replace(/https?:\/\/[^\s)]+/g, "");
  assert.doesNotMatch(
    prose,
    /\b(?:19|20)\d{2}\b/u,
    `${file} contains a date. Describe the behavior in this checkout.`,
  );
  for (const [, task] of prose.matchAll(/\bnpm run ([a-z][a-z0-9:-]*)/g)) {
    assert.ok(Object.hasOwn(pkg.scripts, task), `${file} refers to an unknown npm task ${task}`);
  }
  for (const [, script] of prose.matchAll(/\b(?:node|bash|sh) (scripts\/[\w.-]+\.(?:mjs|sh))\b/g)) {
    assert.ok(existsSync(script), `${file} refers to missing ${script}`);
  }
  if (basename(file) === "SKILL.md") checkSkill(file, content);
  if (speakerGuides.has(file)) checkLabels(file, content);
  links += checkLinks(file, content);
}

assert.ok(
  !missingLabels.size,
  `Missing from the interface source:\n${[...missingLabels].join("\n")}`,
);
for (const file of ["README.md", "AGENTS.md", "CONTRIBUTING.md"]) {
  assert.ok(references.has(file), `Missing ${file}`);
}
assert.ok(
  references.get("README.md").has("CONTRIBUTING.md"),
  "Link CONTRIBUTING.md from README.md",
);
const reachable = new Set(["README.md", "AGENTS.md"]);
for (const file of reachable) {
  for (const target of references.get(file) ?? []) reachable.add(target);
}
for (const file of docs) {
  if (basename(file) === "SKILL.md")
    assert.ok(
      references.get("AGENTS.md").has(file),
      `Link ${file} from AGENTS.md with its trigger`,
    );
  if (file.startsWith("docs/") || file === "CONTRIBUTING.md")
    assert.ok(reachable.has(file), `${file} must be reachable from README.md or AGENTS.md`);
}
console.log(`Checked ${links} local links in ${docs.length} documentation and instruction files.`);

if (affected.size)
  console.log(`Review guides linking to changed files: ${[...affected].join(", ")}`);
