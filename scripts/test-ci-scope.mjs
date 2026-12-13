import assert from "node:assert/strict";
import { test } from "node:test";
import { selectTests } from "./ci-scope.mjs";

const base = "base";
const full = { unit: "all", browsers: "all", desktop: "full" };
const none = { unit: "none", browsers: "none", desktop: "none" };
const scope = (...paths) =>
  selectTests(
    paths.map((path) => ["M", path]),
    base,
  );

test("documentation and isolated test edits leave the app alone", () => {
  assert.deepEqual(scope("README.md", "docs/assets/practice.png"), none);
  assert.deepEqual(scope("src/ui/turn.test.ts"), { ...none, unit: base });
  assert.deepEqual(scope("tests/mic.spec.ts"), { ...none, browsers: base });
  assert.deepEqual(scope("tests/desktop.ts", "tests/mic.spec.ts"), { ...none, browsers: "all" });
});

test("renderer changes exercise both browsers and the packaged window", () => {
  assert.deepEqual(scope("src/styles.css"), { ...none, browsers: "all", desktop: "window" });
  assert.deepEqual(scope("tests/mic.spec.ts", "src/ui/LiveInput.tsx"), {
    unit: base,
    browsers: "all",
    desktop: "window",
  });
});

test("native changes include Rust and compose with frontend checks in either order", () => {
  const rust = "src-tauri/src/audio.rs";
  const ui = "src/practice/feedback.ts";
  assert.deepEqual(scope(rust, "tests/native-smoke.mjs"), { ...none, desktop: "native" });
  assert.deepEqual(scope(ui, rust), { unit: base, browsers: "all", desktop: "native" });
  assert.deepEqual(scope(rust, ui), scope(ui, rust));
});

test("uncertain changes, deletions and shared inputs run everything", () => {
  assert.deepEqual(scope(), full);
  assert.deepEqual(selectTests([["D", "src/app.ts"]], base), full);
  for (const path of [
    "package-lock.json",
    "src-tauri/build.rs",
    ".github/workflows/ci.yml",
    "new",
  ]) {
    assert.deepEqual(scope("docs/testing.md", path), full);
  }
});
