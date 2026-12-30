#!/bin/bash
set -euo pipefail

if find Sources Tests Resources scripts .github .githooks Lisani.xcodeproj -type l -print | grep .; then
    echo 'Use regular files in build inputs.' >&2
    exit 1
fi
if find Sources Tests -type f ! -name '*.swift' ! -name '.DS_Store' -print | grep .; then
    echo 'Only Swift source files belong in the app and test targets.' >&2
    exit 1
fi
if grep -Enr --include='*.swift' '(^|[[:space:]])//|/\*' Sources Tests ||
    grep -En '^[[:space:]]*#([^!]|$)' scripts/*.sh .githooks/* Makefile .github/workflows/*.yml; then
    echo 'Remove source comments.' >&2
    exit 1
fi
if find . -name .git -prune -o -name .build -prune -o -name .local -prune -o -name xcuserdata -prune -o \
    -type f \( -iname '*.md' ! -path ./README.md -o -iname '*.sqlite*' -o -iname '*.p12' -o -iname '*.p8' \
    -o -iname '*.key' -o -iname '*.pem' -o -iname '*.wav' -o -iname '*.pcm' -o -iname '.env*' \) -print | grep .; then
    echo 'Remove private files, recordings or duplicate documentation.' >&2
    exit 1
fi
[[ $(grep -c '^MARKETING_VERSION = [0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*$' Resources/Version.xcconfig) == 1 ]]
[[ $(grep -c '^CURRENT_PROJECT_VERSION = [1-9][0-9]*$' Resources/Version.xcconfig) == 1 ]]
