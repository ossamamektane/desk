#!/bin/bash
# Renames an app in one go, on main: tools/rename.sh OLD NEW [--push]
#   1. main: moves apps/OLD/ to apps/NEW/, points its apps.js line there (order and any name: "..." kept),
#      runs tools/versions.py and commits.
#   2. data branch: moves apps/OLD/data.json to apps/NEW/data.json and commits (in a temporary worktree).
#   3. Lists every other place that still says OLD (tests, native apps, docs): fix those by hand.
#   --push: pushes the data branch first, then main, back to back (so no device saves under the old name between).
# Let every device sync first. Nothing is deleted: the data file moves, with its history.
set -euo pipefail
cd "$(dirname "$0")/.."
OLD="${1:-}"; NEW="${2:-}"; PUSH="${3:-}"
[[ "$OLD" =~ ^[a-z0-9-]+$ && "$NEW" =~ ^[a-z0-9-]+$ ]] || { echo "Usage: tools/rename.sh OLD NEW [--push]  (lowercase letters, digits, dashes)"; exit 1; }
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || { echo "Run it on main (git checkout main)."; exit 1; }
[ -d "apps/$OLD" ] || { echo "No apps/$OLD/"; exit 1; }
[ ! -e "apps/$NEW" ] || { echo "apps/$NEW/ already exists"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Commit or set aside your changes first (git status)."; exit 1; }
git fetch -q origin main data
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "main isn't the same as GitHub's: pull or push first."; exit 1; }

git mv "apps/$OLD" "apps/$NEW"
python3 - "$OLD" "$NEW" <<'PY'
import sys; old, new = sys.argv[1:]
t = open("apps.js").read(); s = t.replace('"apps/%s/"' % old, '"apps/%s/"' % new)
if s == t: sys.exit("apps.js has no line for apps/%s/" % old)
open("apps.js", "w").write(s)
PY
python3 tools/versions.py . >/dev/null
git add -A -- "apps/$NEW" apps.js versions.json index.html
git commit -qm "Rename the $OLD app to $NEW (its folder; its data moves on the data branch)"

TMP=$(mktemp -d); trap 'git worktree remove --force "$TMP" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
git worktree add -q --detach "$TMP" origin/data
DATA=""
if [ -f "$TMP/apps/$OLD/data.json" ]; then
  [ ! -e "$TMP/apps/$NEW/data.json" ] || { echo "apps/$NEW/data.json is already on the data branch: move it by hand."; exit 1; }
  mkdir -p "$TMP/apps/$NEW"; git -C "$TMP" mv "apps/$OLD/data.json" "apps/$NEW/data.json"
  git -C "$TMP" commit -qm "Rename the $OLD app's data to apps/$NEW/data.json"
  DATA=$(git -C "$TMP" rev-parse HEAD)
else echo "(No apps/$OLD/data.json on the data branch: nothing to move.)"; fi

if [ "$PUSH" = "--push" ]; then
  [ -z "$DATA" ] || git push -q origin "$DATA:refs/heads/data"
  git push -q origin HEAD:main
  echo "Pushed: ${DATA:+data, then }main."
else
  echo "Committed (not pushed). To publish, data first, then main:"
  [ -z "$DATA" ] || echo "  git push origin $DATA:refs/heads/data"
  echo "  git push origin HEAD:main"
fi
echo "Still saying \"$OLD\" (check each; tests and native apps may need it changed):"
git grep -n -w -I "$OLD" -- . ":!apps/$NEW" ':!versions.json' | cut -c1-160 || echo "  nothing"
