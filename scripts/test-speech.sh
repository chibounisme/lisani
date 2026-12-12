#!/bin/bash
set -euo pipefail

dir=$(mktemp -d)
trap 'rm -f "$dir/answer.wav"; rmdir "$dir"' EXIT
export LISANI_TEST_WAV="$dir/answer.wav"
/usr/bin/say -v Samantha -r 153 --file-format=WAVE --data-format=LEI16@16000 \
  -o "$LISANI_TEST_WAV" \
  "I recommend we wait until Thursday. Two customers cannot check out. We should test the fix before we ship."
cargo test --locked --manifest-path src-tauri/Cargo.toml local_audio_keeps -- --ignored --nocapture
