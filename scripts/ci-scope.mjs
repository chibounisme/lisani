import { spawnSync } from "node:child_process";

const full = { unit: "all", browsers: "all", desktop: "full" };

export function selectTests(changes, base) {
  if (!changes.length) return full;
  const scope = { unit: "none", browsers: "none", desktop: "none" };
  for (const [status, path] of changes) {
    if (status !== "A" && status !== "M") return full;
    if (/^(AGENTS|README|CONTRIBUTING)\.md$|^docs\/.*\.(md|png|jpg|svg)$/.test(path)) continue;
    if (/^src\/.*\.test\.ts$/.test(path)) {
      scope.unit = base;
    } else if (/^tests\/.*\.spec\.ts$/.test(path)) {
      if (scope.browsers === "none") scope.browsers = base;
    } else if (/^tests\/.*\.ts$/.test(path)) {
      scope.browsers = "all";
    } else if (/^src\/.*\.(tsx?|css)$/.test(path) || path === "index.html") {
      if (/\.tsx?$/.test(path)) scope.unit = base;
      // Playwright loads the app over HTTP, outside its test import graph.
      scope.browsers = "all";
      if (scope.desktop === "none") scope.desktop = "window";
    } else if (/^src-tauri\/src\/.*\.rs$|^tests\/native-.*\.mjs$|^tests\/ubuntu\.py$/.test(path)) {
      scope.desktop = "native";
    } else {
      return full;
    }
  }
  return scope;
}

function scopeSince(ref) {
  if (!ref) return full;
  const git = (...args) => spawnSync("git", args, { encoding: "utf8" });
  const base = git("merge-base", "--", ref, "HEAD");
  if (base.status !== 0) {
    console.error("No common base. Running all checks.");
    return full;
  }
  const sha = base.stdout.trim();
  const diff = git("diff", "--name-status", "-z", "--no-renames", sha, "HEAD", "--");
  if (diff.status !== 0) {
    console.error("Cannot read changed paths. Running all checks.");
    return full;
  }
  const fields = diff.stdout.split("\0");
  const changes = [];
  for (let i = 0; i < fields.length - 1; i += 2) changes.push([fields[i], fields[i + 1]]);
  return selectTests(changes, sha);
}

if (import.meta.main) {
  for (const [key, value] of Object.entries(scopeSince(process.argv[2]))) {
    console.log(`${key}=${value}`);
  }
}
