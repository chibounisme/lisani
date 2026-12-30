#!/bin/bash
set -euo pipefail
umask 077

fail() {
    echo "$1" >&2
    exit 1
}

[[ ${GITHUB_ACTIONS:-} == true && ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]] ||
    fail 'Release requires manual dispatch in GitHub Actions.'
[[ ${GITHUB_REF:-} == refs/heads/main ]] || fail 'Only main can be released.'
version=$(awk '$1 == "MARKETING_VERSION" {print $3}' Resources/Version.xcconfig)
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $version == "${RELEASE_VERSION:-}" ]] ||
    fail 'Version must match MARKETING_VERSION without the v prefix.'
tag="v$version"
asset="Lisani-$version-macOS.zip"
app=.build/Build/Products/Release/Lisani.app

verify_remote() {
    [[ -n ${GH_TOKEN:-} ]] || fail 'Missing GitHub token.'
    local repo="repos/$GITHUB_REPOSITORY" head tags releases
    head=$(gh api "$repo/git/ref/heads/main" --jq '.object.sha')
    [[ $head == "$GITHUB_SHA" ]] || fail 'The requested commit is no longer the tip of main.'
    tags=$(gh api "$repo/git/matching-refs/tags/$tag")
    jq -e --arg ref "refs/tags/$tag" 'type == "array" and all(.[]; .ref != $ref)' <<< "$tags" >/dev/null ||
        fail 'The release tag already exists or could not be verified.'
    releases=$(gh api --paginate "$repo/releases?per_page=100" --jq '.[].tag_name')
    if grep -Fxq "$tag" <<< "$releases"; then
        fail 'A release already exists for this version.'
    fi
}

cleanup() {
    local status=$?
    if [[ -e $keychain ]]; then
        security delete-keychain "$keychain" || status=1
    fi
    rm -rf "$work"
    exit "$status"
}

sign_and_package() {
    for secret in DEVELOPER_ID_CERTIFICATE_BASE64 DEVELOPER_ID_CERTIFICATE_PASSWORD APPLE_TEAM_ID \
        APPLE_API_PRIVATE_KEY_BASE64 APPLE_API_KEY_ID APPLE_API_ISSUER_ID; do
        [[ -n ${!secret:-} ]] || fail "Missing release secret $secret."
    done
    [[ $APPLE_TEAM_ID =~ ^[A-Z0-9]{10}$ ]] || fail 'Invalid Apple team ID.'
    [[ $APPLE_API_KEY_ID =~ ^[A-Z0-9]+$ ]] || fail 'Invalid App Store Connect key ID.'
    local password identity details
    work=$(mktemp -d "$RUNNER_TEMP/lisani-signing.XXXXXXXX")
    keychain="$work/release.keychain-db"
    trap cleanup EXIT
    trap 'exit 1' HUP INT TERM
    printf '%s' "$DEVELOPER_ID_CERTIFICATE_BASE64" | base64 --decode > "$work/signing.p12"
    printf '%s' "$APPLE_API_PRIVATE_KEY_BASE64" | base64 --decode > "$work/AuthKey.p8"
    unset DEVELOPER_ID_CERTIFICATE_BASE64 APPLE_API_PRIVATE_KEY_BASE64
    password=$(openssl rand -hex 32)
    security create-keychain -p "$password" "$keychain"
    security unlock-keychain -p "$password" "$keychain"
    security import "$work/signing.p12" -k "$keychain" -f pkcs12 -x \
        -P "$DEVELOPER_ID_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
    unset DEVELOPER_ID_CERTIFICATE_PASSWORD
    security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
    identity=$(security find-identity -v -p codesigning "$keychain" |
        awk -v team="$APPLE_TEAM_ID" '/"Developer ID Application: / && index($0, "(" team ")") {print $2}')
    [[ $identity =~ ^[[:xdigit:]]{40}$ ]] || fail 'Expected one valid Developer ID Application identity.'
    codesign --force --sign "$identity" --keychain "$keychain" --options runtime --timestamp \
        --entitlements Resources/Lisani.entitlements "$app"
    security delete-keychain "$keychain"
    rm -f "$work/signing.p12"
    details=$(codesign --display --verbose=4 "$app" 2>&1)
    grep -Fxq "TeamIdentifier=$APPLE_TEAM_ID" <<< "$details"
    grep -q '^Authority=Developer ID Application:' <<< "$details"
    grep -Eq 'flags=.*runtime' <<< "$details"
    grep -q '^Timestamp=' <<< "$details"
    bash scripts/verify.sh "$app"

    ditto -c -k --sequesterRsrc --keepParent "$app" "$work/submission.zip"
    xcrun notarytool submit "$work/submission.zip" --key "$work/AuthKey.p8" \
        --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER_ID" \
        --wait --timeout 45m --output-format json > "$work/notary.json"
    jq -r '.id, .status' "$work/notary.json"
    jq -e '.status == "Accepted"' "$work/notary.json" >/dev/null || fail 'Notarization failed.'
    xcrun stapler staple "$app"
    xcrun stapler validate "$app"
    bash scripts/verify.sh "$app"
    spctl --assess --type execute --verbose "$app"

    mkdir "$output"
    ditto -c -k --sequesterRsrc --keepParent "$app" "$output/$asset"
    (cd "$output" && shasum -a 256 "$asset" > "$asset.sha256")
}

publish() {
    (cd "$output" && shasum -a 256 --check "$asset.sha256")
    verify_remote
    local repo="repos/$GITHUB_REPOSITORY" pushed
    gh api --method POST "$repo/git/refs" -f ref="refs/tags/$tag" -f sha="$GITHUB_SHA" --silent
    pushed=$(gh api "$repo/git/ref/tags/$tag" --jq '.object.sha')
    [[ $pushed == "$GITHUB_SHA" ]] || fail 'Release tag does not point to the verified commit.'
    gh release create "$tag" "$output/$asset" "$output/$asset.sha256" \
        --repo "$GITHUB_REPOSITORY" --verify-tag --target "$GITHUB_SHA" --title "Lisani $version" --generate-notes
}

[[ ${GITHUB_SHA:-} =~ ^[[:xdigit:]]{40}$ && $(git rev-parse HEAD) == "$GITHUB_SHA" ]] ||
    fail 'The checkout does not match the workflow commit.'
git diff --quiet HEAD -- || fail 'Tracked files changed after checkout.'
output="${RUNNER_TEMP:?}/lisani-$GITHUB_SHA"
case ${1:-} in
    verify) verify_remote ;;
    package) sign_and_package ;;
    publish) publish ;;
    *) fail 'Expected verify, package or publish.' ;;
esac
