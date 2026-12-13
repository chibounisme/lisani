#!/bin/sh
set -eu
sudo apt-get update
sudo apt-get install -y --no-install-recommends \
  build-essential cmake clang libclang-dev pkg-config libatomic1 \
  ca-certificates curl wget file git openssl libssl-dev libasound2-dev \
  libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libsecret-1-dev \
  libxdo-dev patchelf xvfb xauth dbus-x11 espeak-ng sox shellcheck
