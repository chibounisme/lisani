#!/bin/sh
set -eu

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
root=$PWD
(
  unset T3CODE_WORKTREE_PATH
  export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
  git init -qb main "$tmp/primary"
  cd "$tmp/primary"
  git config user.name Tester
  git config user.email test@example.invalid
  cp "$root/.gitignore" .
  git add .gitignore
  git commit -qm initial
  tree="$tmp/task checkout"
  git worktree add -qb work/task "$tree"
  git worktree add -qb work/other "$tmp/other"
  finish="$root/scripts/finish-worktree.mjs"
  keep() {
    node "$finish" "$tree"
    test -d "$tree"
    git show-ref --quiet --verify refs/heads/work/task
  }
  node "$finish" "$PWD"
  git worktree add -qb t3/topic "$tmp/alias/automatic"
  mv "$tmp/alias" "$tmp/physical"
  node -e 'require("node:fs").symlinkSync(process.argv[1], process.argv[2], "junction")' \
    "$tmp/physical" "$tmp/alias"
  node "$finish" "$tmp/physical/automatic"
  test ! -e "$tmp/physical/automatic"
  test -z "$(git branch --list t3/topic)"
  git -C "$tree" branch -m personal
  node "$finish" "$tree"
  git -C "$tree" branch -m work/task
  git worktree lock "$tree"
  keep
  git worktree unlock "$tree"
  metadata=$(git -C "$tree" rev-parse --absolute-git-dir)
  git rev-parse HEAD > "$metadata/MERGE_HEAD"
  keep
  rm "$metadata/MERGE_HEAD"
  echo private > "$tree/.env"
  keep
  mv "$tree/.env" "$tree/draft"
  keep
  git -C "$tree" add draft
  keep
  git -C "$tree" commit -qm task
  git init --bare -qb main "$tmp/remote"
  git remote add origin "$tmp/remote"
  git push -qu origin main work/task
  keep
  git push -q origin work/task:main
  git update-ref -d refs/remotes/origin/work/task
  mkdir -p "$tree/node_modules" "$tree/.local/bin"
  touch "$tree/node_modules/build" "$tree/.local/bin/gitleaks"
  node "$finish" "$tree"
  test ! -e "$tree"
  test -z "$(git branch --list work/task)"
  git --git-dir="$tmp/remote" show-ref --quiet --verify refs/heads/work/task
  test -d "$tmp/other"
  git show-ref --quiet --verify refs/heads/work/other
  cd "$tmp"
  git init -q
  cp -R "$root/.githooks" .
  printf '#!/bin/sh\nexit 0\n' > .git/hooks/post-merge
  chmod +x .git/hooks/post-merge
  if sh "$root/scripts/install-hooks.sh" 2>output; then exit 1; fi
  grep -q 'post-merge' output
  test -x .git/hooks/post-merge
  git config core.hooksPath custom
  if sh "$root/scripts/install-hooks.sh" 2>output; then exit 1; fi
  test "$(git config --local core.hooksPath)" = custom
  git config --unset core.hooksPath
  unlink .git/hooks/post-merge
  sh "$root/scripts/install-hooks.sh"
  sh "$root/scripts/install-hooks.sh"
  test "$(git config --local core.hooksPath)" = .githooks
)

export GIT_INDEX_FILE="$tmp/index"
GIT_ALTERNATE_OBJECT_DIRECTORIES="$(git rev-parse --path-format=absolute --git-path objects)"
export GIT_ALTERNATE_OBJECT_DIRECTORIES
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
printf 'test = "ghp_%s"\n' "$(openssl rand -base64 64 | tr -dc 'a-zA-Z0-9' | cut -c1-36)" | reject test.txt 'leaks found'
printf '# Update %s\n' "$(date +%Y)" | reject docs/dated.md 'contains a date'
echo '[Practice](product.md#missing)' | reject docs/link.md 'missing section'
echo 'npm run missing' | reject docs/setup.md 'unknown npm task'
echo "Staged checks rejected nine bad snapshots and left the index intact."

for subject in 'fix: restore the last take' 'feat(audio): replay a gap' 'fix(history)!: change the file format' 'fixup! feat: show progress'; do
  printf '%s\n' "$subject" > "$tmp/message"
  .githooks/commit-msg "$tmp/message"
done
for subject in 'changes' 'feat:' 'feat(): empty scope' 'fix:   ' 'unknown: change layout'; do
  printf '%s\n' "$subject" > "$tmp/message"
  if .githooks/commit-msg "$tmp/message" 2>"$tmp/output"; then
    echo "Accepted an invalid subject" >&2
    exit 1
  fi
  grep -q 'Conventional Commit' "$tmp/output"
done
echo "Commit hooks accepted scoped changes and rejected invalid messages."
