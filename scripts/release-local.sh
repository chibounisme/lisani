#!/bin/bash
set -euo pipefail

if [[ $(uname -sm) != "Darwin arm64" ]]; then
  echo "Build Lisani on an Apple silicon Mac." >&2
  exit 1
fi
revision=$(git rev-parse HEAD)
require_clean_checkout() {
  local changes
  changes=$(git status --porcelain)
  if [[ -n $changes || $(git rev-parse HEAD) != "$revision" ]]; then
    echo "Commit the reviewed changes before packaging." >&2
    exit 1
  fi
}

require_clean_checkout
unset TAURI_SIGNING_PRIVATE_KEY TAURI_SIGNING_PRIVATE_KEY_PATH TAURI_SIGNING_PRIVATE_KEY_PASSWORD
npm run verify
npm run security
require_clean_checkout
version=$(node -p "require('./package.json').version")
CARGO_NET_OFFLINE=true npm run tauri -- build --ci --no-sign --bundles app -- --locked --offline

app=src-tauri/target/release/bundle/macos/Lisani.app
codesign --force --sign - --entitlements src-tauri/entitlements.plist "$app"
codesign --verify --deep --strict "$app"

mkdir -p releases
stage=$(mktemp -d "$PWD/releases/.package-XXXXXX")
trap 'rm -rf "$stage"' EXIT
zip="Lisani-$version-macos-arm64.zip"
ditto -c -k --keepParent "$app" "$stage/$zip"
ditto -x -k "$stage/$zip" "$stage"
copy="$stage/Lisani.app"
info="$copy/Contents/Info.plist"
binary="$copy/Contents/MacOS/lisani"
codesign --verify --deep --strict "$copy"
cmp "$app/Contents/MacOS/lisani" "$binary"
codesign --display --entitlements - "$copy" > "$stage/entitlements.plist"
[[ $(plutil -extract 'com\.apple\.security\.device\.audio-input' raw "$stage/entitlements.plist") == true ]]
[[ $(plutil -extract CFBundleIdentifier raw "$info") == app.lisani.desktop ]]
[[ $(plutil -extract CFBundleShortVersionString raw "$info") == "$version" ]]
[[ $(plutil -extract CFBundleVersion raw "$info") == "$version" ]]
[[ -n $(plutil -extract NSMicrophoneUsageDescription raw "$info") ]]
[[ $(lipo -archs "$binary") == arm64 ]]
cmp src-tauri/resources/Whisper-LICENSE.txt "$copy/Contents/Resources/resources/Whisper-LICENSE.txt"
otool -L "$binary" > "$stage/libraries"
if tail -n +2 "$stage/libraries" | grep -Ev '^[[:space:]]+/(System/Library|usr/lib)/'; then
  echo "Unexpected library dependency." >&2
  exit 1
fi
if LC_ALL=C grep -aEq 'Native desktop check passed|window\.lisaniCheck' "$binary"; then
  echo "Desktop test code is present in the app." >&2
  exit 1
fi
unexpected=$(find "$copy" -type f ! -path "$binary" ! -path "$info" \
  ! -path "$copy/Contents/Resources/icon.icns" \
  ! -path "$copy/Contents/Resources/resources/Whisper-LICENSE.txt" \
  ! -path "$copy/Contents/_CodeSignature/CodeResources")
if [[ -n $unexpected ]]; then
  echo "Unexpected files in the app bundle:" >&2
  echo "$unexpected" >&2
  exit 1
fi

cp docs/release-notes.md "$stage/notes.md"
echo "$revision" > "$stage/revision.txt"
(
  cd "$stage"
  shasum -a 256 "$zip" > "$zip.sha256"
  shasum -a 256 -c "$zip.sha256"
)
require_clean_checkout
mv "$stage/$zip" "$stage/$zip.sha256" "$stage/notes.md" "$stage/revision.txt" releases/
echo "Local build at releases/$zip"
