#!/bin/sh
set -eu
for hook in pre-commit commit-msg; do
  if [ ! -x ".githooks/$hook" ]; then
    echo "Restore the executable bit on .githooks/$hook before installing hooks." >&2
    exit 1
  fi
done
current=$(git config --get core.hooksPath || true)
case "$current" in
  .githooks) exit 0 ;;
  "") ;;
  *) echo "Existing Git hooks in $current. Chain both Lisani hooks from there." >&2; exit 1 ;;
esac

for hook in "$(git rev-parse --git-path hooks)"/*; do
  case "$hook" in *.sample) continue ;; esac
  if [ -f "$hook" ] && [ -x "$hook" ]; then
    echo "Found $hook. Keep your hooks directory and chain both Lisani hooks." >&2
    exit 1
  fi
done
git config --local core.hooksPath .githooks
