import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const read = (file) => readFileSync(file, "utf8");
const manifest = "src-tauri/Cargo.toml";
const badge = "docs/assets/version.svg";
const { version } = JSON.parse(read("package.json"));
assert.match(version, /^\d+\.\d+\.\d+$/);

if (process.argv.includes("--sync")) {
  writeFileSync(manifest, read(manifest).replace(/^version = "[^"]+"/m, `version = "${version}"`));
  writeFileSync(badge, read(badge).replaceAll(/v\d+\.\d+\.\d+/g, `v${version}`));
  execFileSync(
    "cargo",
    [
      "metadata",
      "--offline",
      "--format-version",
      "1",
      "--manifest-path",
      manifest,
      "--filter-platform",
      execFileSync("rustc", ["-vV"], { encoding: "utf8" }).match(/^host: (\S+)/m)[1],
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}
const lock = JSON.parse(read("package-lock.json"));
assert.equal(lock.version, version);
assert.equal(lock.packages[""].version, version);
assert.equal(read(manifest).match(/^version = "([^"]+)"/m)?.[1], version);
assert.equal(
  read("src-tauri/Cargo.lock").match(/name = "lisani"\nversion = "([^"]+)"/)?.[1],
  version,
);
assert.equal(JSON.parse(read("src-tauri/tauri.conf.json")).version, "../package.json");
assert.equal(read(badge).match(/v(\d+\.\d+\.\d+)<\/text>/)?.[1], version);
console.log(`Lisani ${version} matches the frontend, native crate, lockfiles and badge.`);
