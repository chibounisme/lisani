#!/bin/bash
set -euo pipefail

[[ $(uname -s) == Linux ]] || { echo "Use a disposable Linux session." >&2; exit 1; }
dir=$(mktemp -d /tmp/lisani-sound.XXXXXXXX)
export PULSE_RUNTIME_PATH="$dir/pulse"
export PULSE_STATE_PATH="$dir/state"
export PULSE_COOKIE="$dir/cookie"
export PULSE_SERVER="unix:$dir/native"
export ALSA_CONFIG_PATH="$dir/asound.conf"
export PULSE_SINK=lisani
export PULSE_SOURCE=lisani.monitor
mkdir "$PULSE_RUNTIME_PATH" "$PULSE_STATE_PATH"
cat > "$ALSA_CONFIG_PATH" <<EOF
pcm.!default {
  type pulse
  server "$PULSE_SERVER"
  hint { show on description "Lisani test output" }
}
pcm.lisani_monitor {
  type pulse
  server "$PULSE_SERVER"
  device "lisani.monitor"
  hint { show on description "Lisani test monitor" }
}
EOF

pulseaudio -n --daemonize=no --exit-idle-time=-1 --use-pid-file=no --disable-shm \
  -L "module-native-protocol-unix socket=$dir/native" \
  -L "module-null-sink sink_name=lisani channels=2 rate=48000" >"$dir/server.log" 2>&1 &
server=$!
cleanup() {
  kill "$server" 2>/dev/null || true
  wait "$server" || true
  rm -rf "$dir"
}
trap cleanup EXIT
for _ in {1..100}; do
  if pactl info >/dev/null 2>&1; then break; fi
  sleep 0.05
done
if ! kill -0 "$server" 2>/dev/null; then cat "$dir/server.log" >&2; exit 1; fi
sources=$(pactl list short sources | cut -f2)
test "$sources" = lisani.monitor

export LISANI_TEST_SPEECH="$dir/speech.wav"
espeak-ng -w "$LISANI_TEST_SPEECH" "I can send the final version after lunch."
cargo test --locked --manifest-path src-tauri/Cargo.toml virtual_microphone -- --ignored
npm run test:playback

cat > "$dir/missing-output.conf" <<EOF
pcm.!default {
  type pulse
  server "unix:$dir/unavailable"
  hint { show on description "Unavailable default" }
}
pcm.lisani_backup {
  type pulse
  server "$PULSE_SERVER"
  device "lisani"
  hint { show on description "Other output" }
}
EOF
ALSA_CONFIG_PATH="$dir/missing-output.conf" \
  cargo test --locked --manifest-path src-tauri/Cargo.toml a_failed_default_output -- --ignored

if [[ ${1:-} == --package ]]; then
  version=$(node -p "require('./package.json').version")
  package="Lisani_${version}_$(dpkg --print-architecture).deb"
  dpkg-deb -x "src-tauri/target/release/bundle/deb/$package" "$dir/app"
  export XDG_DATA_HOME="$dir/data" XDG_CONFIG_HOME="$dir/config" XDG_CACHE_HOME="$dir/cache"
  export XDG_RUNTIME_DIR="$dir/runtime"
  mkdir -m 700 "$XDG_RUNTIME_DIR"
  export WEBKIT_FORCE_ACCESSIBILITY=1 MESA_SHADER_CACHE_DISABLE=true
  unset NO_AT_BRIDGE GNOME_KEYRING_CONTROL
  timeout 100 xvfb-run -a dbus-run-session -- /usr/bin/python3 tests/ubuntu.py "$dir/app/usr/bin/lisani"
fi
