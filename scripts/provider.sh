#!/bin/bash
set -euo pipefail
if [[ -z "${OPENAI_API_KEY:-}" ]]; then
  read -rs -p "OpenAI API key for this session (hidden): " OPENAI_API_KEY
  printf '\n'
  export OPENAI_API_KEY
fi
exec node scripts/provider.mjs
