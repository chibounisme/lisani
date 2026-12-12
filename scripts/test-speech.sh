#!/bin/bash
set -euo pipefail

dir=$(mktemp -d)
trap 'rm -f "$dir/answer.wav" "$dir/status"; rmdir "$dir"' EXIT
export LISANI_TEST_WAV="$dir/answer.wav"
/usr/bin/say -v Samantha -r 153 --file-format=WAVE --data-format=LEI16@16000 \
  -o "$LISANI_TEST_WAV" \
  "I recommend we wait until Thursday. Two customers cannot check out. We should test the fix before we ship."
if [[ ${1:-} == --desktop ]]; then
  cargo run --locked --manifest-path src-tauri/Cargo.toml --features smoke | tee "$dir/status"
  grep -qx "Native desktop check passed" "$dir/status"
else
  cargo test --locked --manifest-path src-tauri/Cargo.toml local_audio_keeps -- --ignored --nocapture
fi
