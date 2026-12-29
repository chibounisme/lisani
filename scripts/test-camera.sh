#!/bin/sh
set -eu

xcrun swift-format lint --strict src-tauri/src/camera/*.swift tests/native/*.swift
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
xcrun swiftc -parse-as-library -module-cache-path "$dir/modules" \
  src-tauri/src/camera/Camera.swift tests/native/CameraFrames.swift -o "$dir/frames"
"$dir/frames"
