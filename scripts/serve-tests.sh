#!/bin/sh
set -eu

dir=$(mktemp -d "${TMPDIR:-/tmp}/lisani-webkit.XXXXXXXX")
trap 'rm -rf "$dir"' EXIT
trap 'exit 0' INT TERM

node_modules/.bin/vite build --outDir "$dir" --emptyOutDir
node_modules/.bin/vite preview --outDir "$dir" --host 127.0.0.1 --port 0
