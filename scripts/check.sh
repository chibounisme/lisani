#!/bin/sh
set -eu
export PATH="$PWD/.local/bin:$PATH"
export CARGO_NET_OFFLINE=true

npm run lint
npm run build

if [ "$(uname -s)" != Darwin ]; then
  npm run check:rust
  echo "Skipping tests outside macOS."
  exit 0
fi

(
  sh scripts/test-camera.sh
  npm run check:rust
  npm run test:rust
  npm run test:update
) &
native=$!
(
  npm test
  npm run test:hooks
  npm run test:version
) &
frontend=$!

status=0
wait "$native" || status=$?
wait "$frontend" || status=$?
if [ "$status" -ne 0 ]; then exit "$status"; fi

if [ "${1:-}" = --ci ] || [ "${1:-}" = --desktop ]; then
  npm run e2e
  bash scripts/test-speech.sh --window
fi

if [ "${1:-}" = --desktop ]; then
  npm run test:speech
  bash scripts/test-speech.sh --desktop
fi
