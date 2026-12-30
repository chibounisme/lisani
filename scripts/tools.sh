#!/bin/bash
set -euo pipefail

case "$(uname -sm)" in
    'Darwin arm64')
        actionlint_arch=arm64
        shellcheck_arch=aarch64
        gitleaks_arch=arm64
        actionlint_sha=aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f
        shellcheck_sha=339b930feb1ea764467013cc1f72d09cd6b869ebf1013296ba9055ab2ffbd26f
        gitleaks_sha=b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5
        ;;
    'Darwin x86_64')
        actionlint_arch=amd64
        shellcheck_arch=x86_64
        gitleaks_arch=x64
        actionlint_sha=5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644
        shellcheck_sha=c2c15e08df0e8fbc374c335b230a7ee958c313fa5714817a59aa59f1aa594f51
        gitleaks_sha=dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709
        ;;
    *) echo 'These tools require macOS.' >&2; exit 1 ;;
esac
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

install_tool actionlint "rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_darwin_$actionlint_arch.tar.gz" \
    "$actionlint_sha"
install_tool shellcheck "koalaman/shellcheck/releases/download/v0.11.0/shellcheck-v0.11.0.darwin.$shellcheck_arch.tar.gz" \
    "$shellcheck_sha" shellcheck-v0.11.0/shellcheck
install_tool gitleaks "gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_darwin_$gitleaks_arch.tar.gz" \
    "$gitleaks_sha"
