#!/bin/sh
set -eu

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset TAURI_SIGNING_PRIVATE_KEY TAURI_SIGNING_PRIVATE_KEY_PATH
TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(openssl rand -hex 16)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD
tauri signer generate --ci --password "$TAURI_SIGNING_PRIVATE_KEY_PASSWORD" --write-keys "$tmp/signing.key" >/dev/null
printf 'Review changes to the sample practice.\n' > "$tmp/notes.md"
tar -czf "$tmp/Lisani.app.tar.gz" -C "$tmp" notes.md
tauri signer sign --private-key-path "$tmp/signing.key" --app-version 999.0.1 "$tmp/Lisani.app.tar.gz" >/dev/null
node scripts/release-manifest.mjs "$tmp" 999.0.1
LISANI_UPDATE_TEST="$tmp" cargo test --locked --manifest-path src-tauri/Cargo.toml verify_signed_update -- --ignored
