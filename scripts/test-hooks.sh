#!/bin/sh
set -eu

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_INDEX_FILE="$tmp/index"
export GIT_ALTERNATE_OBJECT_DIRECTORIES="$(git rev-parse --absolute-git-dir)/objects"
export GIT_OBJECT_DIRECTORY="$tmp/objects"
mkdir "$GIT_OBJECT_DIRECTORY"
git read-tree HEAD

reject() {
  git read-tree HEAD
  blob=$(git hash-object -w --stdin)
  git update-index --add --cacheinfo "100644,$blob,$1"
  before=$(git write-tree)
  if .githooks/pre-commit > "$tmp/output" 2>&1; then
    echo "Expected rejection for $1" >&2
    exit 1
  fi
  grep -qi "$2" "$tmp/output" || { cat "$tmp/output"; exit 1; }
  test "$(git write-tree)" = "$before"
}

.githooks/pre-commit
echo 'export const ok = 1;' | reject src/Bad_name.ts filename
awk 'BEGIN {for (i=1;i<=251;i++) print "// line", i}' | reject src/tooLong.ts "251 lines"
echo 'export const key= 0' | reject src/format.ts "format"
echo 'export const x = 1; ' | reject src/space.ts "trailing whitespace"
echo "fixture" | reject src/model.bin 'model files'
printf 'test = "ghp_%s"\n' "$(openssl rand -base64 42 | tr -dc 'a-zA-Z0-9' | cut -c1-36)" | reject test.txt 'leaks found'
printf '# Update %s\n' "$(date +%Y)" | reject docs/dated.md 'contains a date'
echo '[Practice](product.md#missing)' | reject docs/link.md 'missing section'
echo 'npm run missing' | reject docs/setup.md 'unknown npm task'
echo "Staged checks rejected nine bad snapshots and left the index intact."
