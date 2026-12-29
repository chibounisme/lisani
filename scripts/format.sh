#!/bin/sh
set -eu

biome check --write .
cargo fmt --manifest-path src-tauri/Cargo.toml
if [ "$(uname -s)" = Darwin ]; then
  xcrun swift-format format --in-place src-tauri/src/camera/*.swift tests/native/*.swift
fi
