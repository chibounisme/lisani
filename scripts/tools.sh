#!/bin/bash
set -euo pipefail

[[ $(uname -sm) == 'Darwin arm64' ]] || { echo 'Use an Apple silicon Mac for these downloads.' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p .local/bin

install_tool() {
    local name=$1 asset=$2 digest=$3
    curl --fail --silent --show-error --location --proto '=https' --retry 3 \
        "https://github.com/$asset" -o "$work/$name.tar.gz"
    echo "$digest  $work/$name.tar.gz" | shasum -a 256 --check --status
    tar -xOzf "$work/$name.tar.gz" "${4:-$name}" > "$work/$name"
    install -m 755 "$work/$name" ".local/bin/$name"
}

install_tool actionlint rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_darwin_arm64.tar.gz \
    aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f
install_tool shellcheck koalaman/shellcheck/releases/download/v0.11.0/shellcheck-v0.11.0.darwin.aarch64.tar.gz \
    339b930feb1ea764467013cc1f72d09cd6b869ebf1013296ba9055ab2ffbd26f shellcheck-v0.11.0/shellcheck
install_tool gitleaks gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_darwin_arm64.tar.gz \
    b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5
