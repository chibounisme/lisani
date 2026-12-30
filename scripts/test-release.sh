#!/bin/bash
set -euo pipefail

version=$(awk '$1 == "MARKETING_VERSION" {print $3}' Resources/Version.xcconfig)
for scenario in ready branch event prefix injection token checkout dirty stale existing draft offline; do
    result=0
    env -i PATH=/usr/bin:/bin SCENARIO="$scenario" RELEASE_VERSION="$version" \
        /bin/bash -s verify >/dev/null 2>&1 <<'FIXTURE' || result=$?
GITHUB_ACTIONS=true
GITHUB_EVENT_NAME=workflow_dispatch
GITHUB_REF=refs/heads/main
GITHUB_SHA=1111111111111111111111111111111111111111
GITHUB_REPOSITORY=example/lisani
RUNNER_TEMP=/private/tmp
GH_TOKEN=fixture
case "$SCENARIO" in
    branch) GITHUB_REF=refs/heads/other ;;
    event) GITHUB_EVENT_NAME=push ;;
    prefix) RELEASE_VERSION="v$RELEASE_VERSION" ;;
    injection) RELEASE_VERSION+=";true" ;;
    token) unset GH_TOKEN ;;
esac

git() {
    case "$*" in
        'rev-parse HEAD') if [[ $SCENARIO == checkout ]]; then echo mismatch; else echo "$GITHUB_SHA"; fi ;;
        'diff --quiet HEAD --') [[ $SCENARIO != dirty ]] ;;
        *) exit 99 ;;
    esac
}

gh() {
    case "$*" in
        'api repos/example/lisani/git/ref/heads/main '*)
            if [[ $SCENARIO == stale ]]; then echo moved; else echo "$GITHUB_SHA"; fi ;;
        "api repos/example/lisani/git/matching-refs/tags/v$RELEASE_VERSION")
            if [[ $SCENARIO == offline ]]; then return 1; fi
            suffix=-preview
            if [[ $SCENARIO == existing ]]; then suffix=; fi
            printf '[{"ref":"refs/tags/v%s%s"}]\n' "$RELEASE_VERSION" "$suffix" ;;
        'api --paginate repos/example/lisani/releases?'*)
            if [[ $SCENARIO == draft ]]; then echo "v$RELEASE_VERSION"; fi ;;
        *) exit 99 ;;
    esac
}
source scripts/release.sh
FIXTURE
    expected=1
    if [[ $scenario == ready ]]; then expected=0; fi
    if [[ $result != "$expected" ]]; then
        echo "Release check $scenario returned $result, expected $expected." >&2
        exit 1
    fi
done
