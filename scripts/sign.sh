#!/bin/bash
set -euo pipefail

app=${1:?Pass the built app path}
[[ $(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist") == app.lisani.desktop ]]
identity=${LISANI_SIGNING_IDENTITY:-}
if [[ -z $identity ]]; then
    identity=$(security find-identity -p codesigning | awk '/"Lisani Local Development"/ {print $2}' | sort -u)
    if [[ ! $identity =~ ^[0-9A-Fa-f]{40}$ ]]; then
        echo 'Set LISANI_SIGNING_IDENTITY to one local code signing identity.' >&2
        exit 1
    fi
fi
codesign --force --options runtime --sign "$identity" --entitlements Resources/Lisani.entitlements "$app"
bash scripts/verify.sh "$app"
