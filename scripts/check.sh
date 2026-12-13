#!/bin/sh
set -eu
export PATH="$PWD/.local/bin:$PATH"
export CARGO_NET_OFFLINE=true

scope=local
if [ "${1:-}" = --ci ]; then scope=${2:-local}; fi
case "$scope" in
  local)
    npm run lint
    npm run build
    npm test
    ;;
  full|native|window)
    npx --no-install vite build
    ;;
  *) echo "Unknown desktop scope: $scope" >&2; exit 1 ;;
esac

if [ "$scope" != window ]; then
  npm run check:rust
  npm run test:rust
  npm run test:update
fi

if [ "$scope" = local ] || [ "$scope" = full ]; then
  npm run test:hooks
  if [ "$scope" = local ] || [ "${RUNNER_OS:-}" = Linux ]; then npm run test:version; fi
  npm run test:provider
fi

if [ "${1:-}" = --ci ] || [ "${1:-}" = --desktop ]; then
  if [ "$scope" = local ]; then npm run e2e -- --workers=1; fi
  bash scripts/test-speech.sh --window
fi

if [ "${1:-}" = --desktop ]; then
  npm run test:speech
  bash scripts/test-speech.sh --desktop
fi
