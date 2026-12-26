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
camera=$(plutil -extract 'com\.apple\.security\.device\.camera' raw - <<< "$entitlements")
test "$camera" = true || fail "camera entitlement"
if plutil -extract 'com\.apple\.security\.automation\.apple-events' raw - <<< "$entitlements" >/dev/null 2>&1; then
  fail "unexpected automation entitlement"
fi
test "$(plutil -extract CFBundleIdentifier raw "$info")" = app.lisani.desktop || fail "identifier"
for key in CFBundleShortVersionString CFBundleVersion; do
  test "$(plutil -extract "$key" raw "$info")" = "$version" || fail "$key"
done
for file in "$info" "$app"/Contents/Resources/{en,ar}.lproj/InfoPlist.strings; do
  if plutil -extract NSAppleEventsUsageDescription raw "$file" >/dev/null 2>&1; then
    fail "unexpected automation purpose string"
  fi
  for key in NSMicrophoneUsageDescription NSCameraUsageDescription; do
    purpose=$(plutil -extract "$key" raw "$file")
    test -n "$purpose" || fail "$key in $file"
  done
done
test "$(lipo -archs "$binary")" = arm64 || fail "architecture"
cmp "$(dirname "$0")/../src-tauri/resources/Sonora-LICENSE.txt" \
  "$app/Contents/Resources/Sonora-LICENSE.txt" || fail "Sonora license"
paths=$(otool -l "$binary" | awk '
  $1 == "cmd" { rpath = ($2 == "LC_RPATH") }
  rpath && $1 == "path" { sub(/^ *path /, ""); sub(/ \(offset [0-9]+\)$/, ""); print }
')
test "$paths" = /usr/lib/swift || fail "Swift runtime search path"
otool -L "$binary" | awk '
  NR == 1 || $1 ~ /^\/(System\/Library|usr\/lib)\// || $1 == "@rpath/libswift_Concurrency.dylib" { next }
  { print $1; exit 1 }
' || fail "library dependencies"
if LC_ALL=C grep -aEq 'Native desktop check passed|window\.lisaniCheck' "$binary"; then
  fail "embedded desktop test code"
fi
unexpected=$(find "$app" ! -type d ! -path "$binary" ! -path "$info" \
  ! -path "$app/Contents/Resources/icon.icns" \
  ! -path "$app/Contents/Resources/Sonora-LICENSE.txt" \
  ! -path "$app/Contents/Resources/en.lproj/InfoPlist.strings" \
  ! -path "$app/Contents/Resources/ar.lproj/InfoPlist.strings" \
  ! -path "$app/Contents/_CodeSignature/CodeResources")
test -z "$unexpected" || fail "$unexpected"
echo "Verified the signature, permission descriptions, version, architecture, libraries and bundle contents."
