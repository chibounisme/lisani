import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const read = (file) => readFileSync(file, "utf8");
const pkg = JSON.parse(read("package.json"));
const docs = globSync(["*.md", "docs/**/*.md", ".github/**/*.md", ".agents/**/*.md"]);
function anchors(path) {
  const headings = read(path).matchAll(/^#+ (.+)$/gm);
  return Array.from(headings, (m) =>
    m[1]
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-"),
  );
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
  for (const [, href] of content.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (href.startsWith("https://")) continue;
    const [path, anchor] = href.split("#");
    const target = path ? resolve(dirname(file), path) : resolve(file);
    assert.ok(existsSync(target), `${file} links to missing ${href}`);
    if (anchor)
      assert.ok(anchors(target).includes(anchor), `${file} links to missing section ${href}`);
    links++;
  }
}
console.log(`Checked ${links} local links in ${docs.length} Markdown files.`);
