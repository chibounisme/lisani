#!/bin/bash
set -euo pipefail
app=${1:?Pass the path to Lisani.app}
version=${2:?Pass the expected version}
info="$app/Contents/Info.plist"
binary="$app/Contents/MacOS/lisani"

fail() {
  echo "Package check failed for $1." >&2
  exit 1
}

codesign --verify --deep --strict "$app"
entitlements=$(codesign --display --entitlements - --xml "$app")
input=$(plutil -extract 'com\.apple\.security\.device\.audio-input' raw - <<< "$entitlements")
test "$input" = true || fail "microphone entitlement"
if plutil -extract 'com\.apple\.security\.automation\.apple-events' raw - <<< "$entitlements" >/dev/null 2>&1; then
  fail "unexpected automation entitlement"
fi
if plutil -extract NSAppleEventsUsageDescription raw "$info" >/dev/null 2>&1; then
  fail "unexpected automation purpose string"
fi
test "$(plutil -extract CFBundleIdentifier raw "$info")" = app.lisani.desktop || fail "identifier"
for key in CFBundleShortVersionString CFBundleVersion; do
  test "$(plutil -extract "$key" raw "$info")" = "$version" || fail "$key"
done
purpose=$(plutil -extract NSMicrophoneUsageDescription raw "$info")
test -n "$purpose" || fail "microphone description"
test "$(lipo -archs "$binary")" = arm64 || fail "architecture"
cmp src-tauri/resources/Whisper-LICENSE.txt "$app/Contents/Resources/resources/Whisper-LICENSE.txt"
otool -L "$binary" | awk 'NR>1 && $1 !~ /^\/(System\/Library|usr\/lib)\// { print $1; exit 1 }' \
  || fail "library dependencies"
if LC_ALL=C grep -aEq 'Native desktop check passed|window\.lisaniCheck' "$binary"; then
  fail "embedded desktop test code"
fi
unexpected=$(find "$app" ! -type d ! -path "$binary" ! -path "$info" \
  ! -path "$app/Contents/Resources/icon.icns" \
  ! -path "$app/Contents/Resources/resources/Whisper-LICENSE.txt" \
  ! -path "$app/Contents/_CodeSignature/CodeResources")
test -z "$unexpected" || fail "$unexpected"
echo "Verified the signature, microphone access, version, architecture, libraries and bundle contents."
