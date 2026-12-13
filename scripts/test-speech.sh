#!/bin/bash
set -euo pipefail

dir=$(mktemp -d)
trap 'rm -f "$dir/answer.wav" "$dir/status"; rmdir "$dir"' EXIT
unset LISANI_TEST_WAV LISANI_TEST_IDLE
if [[ ${1:-} == --desktop && ${2:-} == --idle ]]; then
  [[ $(uname -s) == Darwin ]] || { echo "Use the macOS desktop job for the hidden window check." >&2; exit 1; }
  export LISANI_TEST_IDLE=1
fi
if [[ ${1:-} != --window ]]; then
  if [[ ! -f .local/models/ggml-base.en.bin ]]; then
    echo "Run npm run test:model to download the English test fixture or npm run test:window without it." >&2
    exit 1
  fi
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
elif [[ ${1:-} == --timing ]]; then
  shift
  cargo test --quiet --locked --manifest-path src-tauri/Cargo.toml "$@" \
    capture::timing::synthetic_speech_timings -- --exact --ignored --nocapture
else
  # Each live preview has a deadline and already uses four CPU threads.
  cargo test --locked --manifest-path src-tauri/Cargo.toml local_audio_keeps -- \
    --ignored --nocapture --test-threads=1
fi
