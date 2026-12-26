#!/bin/bash
set -euo pipefail

[[ $(uname -s) == Darwin ]] || { echo "Desktop tests require macOS." >&2; exit 1; }
dir=$(mktemp -d)
trap 'rm -f "$dir/answer.wav" "$dir/status"; rmdir "$dir"' EXIT
unset LISANI_TEST_WAV
if [[ ${1:-} != --window ]]; then
  export LISANI_TEST_WAV="$dir/answer.wav"
  phrase="I recommend we wait until Thursday. Two customers cannot check out. We should test the fix before we ship."
  /usr/bin/say -v Samantha -r 153 --file-format=WAVE --data-format=LEI16@16000 \
    -o "$LISANI_TEST_WAV" "$phrase"
fi

if [[ ${1:-} == --desktop || ${1:-} == --window ]]; then
  cargo run --locked --manifest-path src-tauri/Cargo.toml --features smoke | tee "$dir/status"
  grep -qx "Native desktop check passed" "$dir/status"
else
  cargo test --locked --manifest-path src-tauri/Cargo.toml "$@" system_audio_preserves_timing_for_live -- \
    --ignored --nocapture | tee "$dir/status"
  grep -q '1 passed;' "$dir/status"
fi
