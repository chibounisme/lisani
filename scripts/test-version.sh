#!/bin/sh
set -eu

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
mkdir -p "$dir/scripts" "$dir/src-tauri/src"
cp package.json package-lock.json rust-toolchain.toml "$dir"
cp src-tauri/build.rs src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json "$dir/src-tauri"
cp src-tauri/src/main.rs "$dir/src-tauri/src"
cp scripts/version.mjs "$dir/scripts"
(
  cd "$dir"
  npm version patch --no-git-tag-version --offline
  node scripts/version.mjs
  npm version minor --no-git-tag-version --offline
  node scripts/version.mjs
  printf 'version = "0.0.0"\n' > src-tauri/Cargo.toml
  if node scripts/version.mjs 2>error.log; then exit 1; fi
  grep -q AssertionError error.log
)
echo "Patch and minor versions stayed in sync. A mismatched crate version failed the check."
