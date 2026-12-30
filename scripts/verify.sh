#!/bin/bash
set -euo pipefail

app=${1:?Pass the built app path}
plist="$app/Contents/Info.plist"
version=$(awk '$1 == "MARKETING_VERSION" {print $3}' Resources/Version.xcconfig)
build=$(awk '$1 == "CURRENT_PROJECT_VERSION" {print $3}' Resources/Version.xcconfig)

field() {
    plutil -extract "$1" raw "$plist"
}

[[ $(field CFBundleIdentifier) == app.lisani.desktop ]]
[[ $(field CFBundleShortVersionString) == "$version" && $(field CFBundleVersion) == "$build" ]]
[[ $(field CFBundleDevelopmentRegion) == en ]]
[[ -n $(field NSMicrophoneUsageDescription) && -n $(field NSCameraUsageDescription) ]]
[[ -s "$app/Contents/Resources/Lisani.icns" ]]
architectures=$(xcrun lipo -archs "$app/Contents/MacOS/Lisani")
[[ $architectures == "x86_64 arm64" || $architectures == "arm64 x86_64" ]]
codesign --verify --deep --strict "$app"
