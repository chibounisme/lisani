#!/bin/sh
set -eu

export PATH="$PWD/.local/bin:$PATH"
if [ "${1:-}" != --lint-only ]; then
  node --test scripts/test-ci-scope.mjs
fi
shellcheck scripts/*.sh .githooks/*
actionlint .github/workflows/*.yml
if command -v gh-actions-lock >/dev/null; then
  gh-actions-lock --verify-local
else
  gh actions-lock --verify-local
fi
