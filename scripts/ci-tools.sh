#!/bin/bash
set -euo pipefail

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
mkdir -p .local/bin

fetch() {
  curl --fail --location --silent --show-error --proto '=https' --retry 3 \
    "https://github.com/$1" -o "$dir/download"
  actual=$(openssl dgst -sha256 -r "$dir/download" | cut -d ' ' -f 1)
  if [[ $actual != "$2" ]]; then
    echo "Checksum mismatch for $1" >&2
    exit 1
  fi
}

case "$(uname -sm)" in
  "Darwin arm64")
    asset=darwin_arm64.tar.gz
    sha=b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5
    ;;
  "Linux x86_64")
    asset=linux_x64.tar.gz
    sha=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
    fetch rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz \
      8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
    tar -xzf "$dir/download" -C .local/bin actionlint
    fetch github/gh-actions-lock/releases/download/v0.5.1/linux-amd64 \
      94009f287cfcc046ff371824824c203a8a44c981ca2dac344052744897c29c3a
    install -m 755 "$dir/download" .local/bin/gh-actions-lock
    if [[ ${1:-} == --security ]]; then
      audit=cargo-audit-x86_64-unknown-linux-gnu-v0.23.0
      fetch "rustsec/rustsec/releases/download/cargo-audit/v0.23.0/$audit.tgz" \
        b77993532b253fcbf550996d7716465ec3d734d4e74e7f87bfb65a19add0fb59
      tar -xzf "$dir/download" -C .local/bin --strip-components=1 "$audit/cargo-audit"
    fi
    ;;
  "Linux aarch64")
    asset=linux_arm64.tar.gz
    sha=e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080
    ;;
  MINGW*" x86_64"|MSYS*" x86_64")
    asset=windows_x64.zip
    sha=d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e
    ;;
  *) echo "Unrecognized runner. Install Gitleaks from the official release." >&2; exit 1 ;;
esac
fetch "gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_$asset" "$sha"
if [[ $asset == *.zip ]]; then
  7z e -tzip -y -o.local/bin "$dir/download" gitleaks.exe
else
  tar -xzf "$dir/download" -C .local/bin gitleaks
fi
.local/bin/gitleaks version
