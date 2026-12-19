import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

const skill = ".agents/skills/listen/SKILL.md";
const instructions = `[Review](${skill})`;
const metadata = "---\nname: listen\ndescription: Review a reply.\n---\n";
const guide = "[Run](../../../CONTRIBUTING.md#run)";
const files = {
  "package.json": JSON.stringify({ scripts: { check: "node scripts/check.mjs" } }),
  "README.md": "[Setup](CONTRIBUTING.md)",
  "CONTRIBUTING.md": "# Run\nnpm run check\n[Rules](docs/rules.md)",
  "AGENTS.md": instructions,
  "docs/rules.md": "[Capture](../src/capture.ts)",
  "src/capture.ts": "",
  [skill]: metadata + guide,
};

function check(t, changes = {}, staged) {
  const cwd = mkdtempSync(join(tmpdir(), "lisani-docs-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [file, text] of Object.entries({ ...files, ...changes })) {
    if (text === null) continue;
    const path = join(cwd, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  const args = [resolve("scripts/check-docs.mjs")];
  if (staged) args.push("--staged");
  const result = spawnSync(process.execPath, args, { cwd, encoding: "utf8", input: staged });
  if (result.error) throw result.error;
  return result;
}

test("a staged snapshot works without Git or dependencies and identifies affected guides", (t) => {
  const result = check(t, { ".local/notes.md": "[Untracked](missing)" }, "src/capture.ts\0");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Review.*docs\/rules\.md/);
  assert.doesNotMatch(result.stdout, /README\.md/);
});

test("a new skill needs a real link from AGENTS.md", (t) => {
  for (const text of [
    skill,
    `<!-- ${instructions} -->`,
    `\`${instructions}\``,
    `!${instructions}`,
    `~~~md\n${instructions}\n~~~`,
  ]) {
    const result = check(t, { "AGENTS.md": text });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /link.*listen\/SKILL.md/i);
  }
});

test("linked badges check the image and the destination", (t) => {
  const result = check(t, {
    "README.md": "[![Build](build.svg)](CONTRIBUTING.md)",
    "build.svg": "",
  });
  assert.equal(result.status, 0, result.stderr);
});

test("each part of a documented control path can come from a different component", (t) => {
  const result = check(t, {
    "README.md": `${files["README.md"]}\n**Settings → Providers**`,
    "src/App.tsx": "<button>Settings</button>",
    "src/labels.ts": 'export const section = "Providers";',
  });
  assert.equal(result.status, 0, result.stderr);
});

test("a renamed control flags every affected speaker guide in one run", (t) => {
  const result = check(t, {
    "README.md": `${files["README.md"]}\n**Old label** [Call](docs/product.md)`,
    "docs/product.md": "**Old label**",
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /README\.md mentions “Old label”/);
  assert.match(result.stderr, /product\.md mentions “Old label”/);
});

for (const [name, changes, message] of [
  ["missing agent instructions", { "AGENTS.md": null }, /missing AGENTS.md/i],
  ["missing setup route", { "README.md": "" }, /link CONTRIBUTING.md/i],
  [
    "a removed control still mentioned in a test",
    {
      "README.md": `${files["README.md"]}\n**Settings → Old label**`,
      "src/App.tsx": "<button>Settings</button>",
      "src/labels.test.ts": 'expect(label).not.toBe("Old label");',
    },
    /Old label/,
  ],
  [
    "broken badge link",
    { "README.md": `${files["README.md"]}\n[![Build](build.svg)](old.md)`, "build.svg": "" },
    /missing old.md/,
  ],
  [
    "broken badge image",
    { "README.md": "[![Build](build.svg)](CONTRIBUTING.md)" },
    /missing build.svg/,
  ],
  [
    "mismatched skill name",
    { [skill]: metadata.replace("listen", "other") + guide },
    /name.*listen/,
  ],
  [
    "invalid skill directory even if the name matches",
    { ".agents/skills/read--it/SKILL.md": metadata.replace("listen", "read--it") + guide },
    /lowercase skill name/,
  ],
  [
    "duplicate skill metadata",
    { [skill]: metadata.replace("name: listen", "name: listen\nname: other") + guide },
    /repeats name/,
  ],
  [
    "overlong skill description",
    { [skill]: metadata.replace("Review a reply.", "a".repeat(1025)) + guide },
    /description/,
  ],
  [
    "empty description",
    { [skill]: metadata.replace("Review a reply.", "") + guide },
    /description/,
  ],
  ["absent frontmatter", { [skill]: guide }, /frontmatter/],
  ["empty skill", { [skill]: metadata }, /instructions/],
  [
    "commented description",
    { [skill]: metadata.replace("Review a reply.", "# TODO") + guide },
    /description/,
  ],
  ["commented skill body", { [skill]: `${metadata}<!-- TODO -->` }, /instructions/],
  ["unreachable guide", { "docs/lost.md": "[Self](lost.md)" }, /lost.md.*reachable/],
  ["stale skill anchor", { [skill]: metadata + guide.replace("#run", "#old") }, /missing section/],
  ["nested instructions", { "src/AGENTS.md": "[Old](../moved.md)" }, /missing .*moved/],
  ["nested skill", { "src/.agents/skills/other/SKILL.md": metadata + guide }, /name.*other/],
  ["tool-specific rule", { ".cursor/rules/audio.mdc": "npm run removed" }, /unknown npm task/],
  [
    "project prompt",
    { ".github/prompts/help.prompt.md": "node scripts/old.mjs" },
    /missing .*old.mjs/,
  ],
]) {
  test(`rejects ${name}`, (t) => {
    const result = check(t, changes);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, message);
  });
}

test("shared feedback instructions need no installed skill", (t) => {
  const result = check(t, {
    [skill]: null,
    "AGENTS.md": "# Speech feedback\n[Rules](docs/rules.md)",
  });
  assert.equal(result.status, 0, result.stderr);
});
