#!/bin/bash
set -euo pipefail
export PATH="$PWD/.local/bin:$PATH"

host=$(rustc -vV | tr -d '\r' | sed -n 's/^host: //p')
case "$host" in
  aarch64-apple-darwin) target=app ;;
  x86_64-pc-windows-msvc) target=nsis ;;
  x86_64-unknown-linux-gnu) target=deb; arch=amd64 ;;
  aarch64-unknown-linux-gnu) target=deb; arch=arm64 ;;
  *) echo "Unsupported release toolchain: $host" >&2; exit 1 ;;
esac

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
if [[ ${1:-} == --ci ]]; then
  sh scripts/check.sh "$@"
else
  npm run verify
  npm run security
fi
require_clean_checkout
version=$(node -p "require('./package.json').version")
CARGO_NET_OFFLINE=true npm run tauri -- build --ci --no-sign --bundles "$target" \
  --config '{"build":{"beforeBuildCommand":null}}' -- --locked --offline

mkdir -p releases
stage=$(mktemp -d "releases/.package-XXXXXX")
trap 'rm -rf "$stage"' EXIT
root=src-tauri/target/release
checksum=(sha256sum)
case "$target" in
  app)
    app="$root/bundle/macos/Lisani.app"
    codesign --force --sign - --entitlements src-tauri/entitlements.plist "$app"
    codesign --verify --deep --strict "$app"
    name="Lisani-$version-macos-arm64.zip"
    ditto -c -k --keepParent "$app" "$stage/$name"
    ditto -x -k "$stage/$name" "$stage"
    copy="$stage/Lisani.app"
    bash scripts/check-app.sh "$copy" "$version"
    cmp "$app/Contents/MacOS/lisani" "$copy/Contents/MacOS/lisani"
    checksum=(shasum -a 256)
    ;;
  nsis)
    name="Lisani_${version}_x64-setup.exe"
    cp "$root/bundle/nsis/$name" "$stage/"
    node scripts/check-installer.mjs "$stage/$name" "$root/lisani.exe" "$stage/contents"
    ;;
  deb)
    name="Lisani_${version}_${arch}.deb"
    cp "$root/bundle/deb/$name" "$stage/"
    node scripts/check-installer.mjs "$stage/$name" "$root/lisani" "$stage/contents"
    ;;
esac

cp docs/release-notes.md "$stage/notes.md"
echo "$revision" > "$stage/revision.txt"
(
  cd "$stage"
  "${checksum[@]}" "$name" > "$name.sha256"
  "${checksum[@]}" -c "$name.sha256"
)
require_clean_checkout
if [[ ${1:-} != --ci ]]; then
  mv "$stage/$name" "$stage/$name.sha256" "$stage/notes.md" "$stage/revision.txt" releases/
  echo "Local build at releases/$name"
fi
