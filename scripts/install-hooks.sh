#!/bin/sh
set -eu
current=$(git config --get core.hooksPath || true)
case "$current" in
  .githooks) exit 0 ;;
  "") ;;
  *) echo "Existing Git hooks in $current. Chain .githooks/pre-commit from there." >&2; exit 1 ;;
esac

if [ -x "$(git rev-parse --git-path hooks/pre-commit)" ]; then
  echo "Existing pre-commit hook. Chain .githooks/pre-commit from it." >&2
  exit 1
fi
git config --local core.hooksPath .githooks
