#!/bin/sh
set -eu
export PATH="$PWD/.local/bin:$PATH"

gitleaks git --log-opts=--all --redact --no-banner .
gitleaks git --staged --redact --no-banner .
npm audit --audit-level=moderate
cargo audit --db "$PWD/.local/rustsec" --file src-tauri/Cargo.lock
