#!/bin/sh
set -eu
export PATH="$PWD/.local/bin:$PATH"
export CARGO_NET_OFFLINE=true

npm run lint
npm run build
npm test
npm run check:rust
npm run test:rust
npm run test:hooks
npm run test:version
npm run test:provider
npm run test:update

if [ "${1:-}" = --ci ] || [ "${1:-}" = --desktop ]; then
  npm run e2e -- --workers=1
  bash scripts/test-speech.sh --window
fi

if [ "${1:-}" = --desktop ]; then
  npm run test:speech
  bash scripts/test-speech.sh --desktop
fi
