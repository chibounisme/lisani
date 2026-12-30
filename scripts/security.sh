#!/bin/bash
set -euo pipefail
export PATH="$PWD/.local/bin:$PATH"
actionlint
bash scripts/test-release.sh
shellcheck scripts/*.sh .githooks/*
gitleaks git --log-opts=--all --redact --no-banner .
gitleaks git --staged --redact --no-banner .
