#!/bin/bash
set -euo pipefail

dir=$(mktemp -d)
trap 'rm -f "$dir/answer.wav" "$dir/status"; rmdir "$dir"' EXIT
unset LISANI_TEST_WAV
if [[ ${1:-} != --window ]]; then
  export LISANI_TEST_WAV="$dir/answer.wav"
  phrase="I recommend we wait until Thursday. Two customers cannot check out. We should test the fix before we ship."
  case "$(uname -s)" in
    Darwin)
      /usr/bin/say -v Samantha -r 153 --file-format=WAVE --data-format=LEI16@16000 \
        -o "$LISANI_TEST_WAV" "$phrase"
      ;;
    Linux)
      espeak-ng -v en-us -s 145 --stdout "$phrase" | sox -t wav - -r 16000 -b 16 -c 1 "$LISANI_TEST_WAV"
      ;;
    MINGW*|MSYS*)
      LISANI_TEST_WAV=$(cygpath -w "$LISANI_TEST_WAV")
      LISANI_PHRASE="$phrase" powershell.exe -NoProfile -NonInteractive -File scripts/speech-fixture.ps1
      ;;
    *) echo "No synthetic voice configured for this system." >&2; exit 1 ;;
  esac
fi

if [[ ${1:-} == --desktop || ${1:-} == --window ]]; then
  cargo run --locked --manifest-path src-tauri/Cargo.toml --features smoke | tee "$dir/status"
  grep -qx "Native desktop check passed" "$dir/status"
else
  cargo test --locked --manifest-path src-tauri/Cargo.toml "$@" system_audio_preserves_timing_for_live -- \
    --ignored --nocapture | tee "$dir/status"
  grep -q '1 passed;' "$dir/status"
fi
