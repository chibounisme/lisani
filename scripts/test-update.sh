#!/bin/sh
set -eu

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset TAURI_SIGNING_PRIVATE_KEY TAURI_SIGNING_PRIVATE_KEY_PATH
TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(openssl rand -hex 16)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD
tauri signer generate --ci --password "$TAURI_SIGNING_PRIVATE_KEY_PASSWORD" --write-keys "$tmp/signing.key" >/dev/null
reject() {
  if node scripts/release-manifest.mjs "$tmp" "$1" 2>"$tmp/error"; then
    echo "Accepted an incomplete or unstable update." >&2
    exit 1
  fi
  test ! -e "$tmp/latest.json"
}
reject 999.0.1
assets=$(node -p "Object.values(require('./src-tauri/resources/update-assets.json')).join(' ')")
for asset in $assets; do
  printf '%s\n' "$asset" > "$tmp/$asset"
  reject 999.0.1
  tauri signer sign --private-key-path "$tmp/signing.key" --app-version 999.0.1 "$tmp/$asset" >/dev/null
done
reject 999.0.1-beta
printf '\n' > "$tmp/notes.md"
reject 999.0.1
printf 'Sample update.\n' > "$tmp/notes.md"
node scripts/release-manifest.mjs "$tmp" 999.0.1
node -e 'require("node:assert/strict").equal(require(process.argv[1]).notes, "Sample update.")' "$tmp/latest.json"
unlink "$tmp/notes.md"
node scripts/release-manifest.mjs "$tmp" 999.0.1
case "$(uname -s)" in
  MINGW*|MSYS*) LISANI_UPDATE_TEST=$(cygpath -w "$tmp") ;;
  *) LISANI_UPDATE_TEST="$tmp" ;;
esac
export LISANI_UPDATE_TEST
cargo test --locked --manifest-path src-tauri/Cargo.toml verify_signed_update -- --ignored
