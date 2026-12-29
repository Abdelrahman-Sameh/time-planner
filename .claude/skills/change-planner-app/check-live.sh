#!/usr/bin/env bash
# Compares every file of the live GitHub Pages site with the latest commit.
# Usage: bash .claude/skills/change-planner-app/check-live.sh [address]
# Waits up to about a minute for a new deployment. Exits with 1 if something still differs.
cd "$(git rev-parse --show-toplevel)" || exit 1

if [ -n "$1" ]; then
  url="${1%/}"
else
  path=$(git remote get-url origin | sed -E 's#^.*github\.com[:/]##; s#\.git$##')
  url="https://$(echo "${path%%/*}" | tr '[:upper:]' '[:lower:]').github.io/${path#*/}"
fi

files=$(git ls-files index.html sw.js manifest.webmanifest icon.svg frontend)
total=$(echo "$files" | wc -l)

differs() {
  live=$(curl -sf -m 15 "$url/$1?check=$RANDOM" | tr -d '\r' | sha1sum)
  mine=$(git show "HEAD:$1" | tr -d '\r' | sha1sum)
  [ "$live" = "$mine" ] || echo "$1"
}

for try in 1 2 3 4 5 6; do
  bad=$(for f in $files; do differs "$f" & done; wait)
  if [ -z "$bad" ]; then
    echo "$url: all $total files match $(git log -1 --format='%h %s')"
    exit 0
  fi
  [ "$try" = 6 ] || sleep 8
done
echo "$url differs from $(git log -1 --format=%h):"
echo "$bad"
exit 1
