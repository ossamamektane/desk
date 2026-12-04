#!/bin/bash
# Runs Desk's tests, one at a time (in parallel some flake), one line each: tools/test.sh [test ...]
# No names: every test (tests/, apps/*/tests/; not the helpers). Logs: $TMPDIR/desk-tests/. Tests listed in
# tools/known-failing.txt were already failing (see that file); they are marked "known", and only
# new failures count. Fix one, then take it off the list.
cd "$(dirname "$0")/.."
LOGS="${TMPDIR:-/tmp}/desk-tests"; mkdir -p "$LOGS"
[ $# -gt 0 ] || set -- $(git ls-files 'tests/*.cjs' 'tests/*/*.cjs' 'apps/*/tests/*.cjs' | grep -v 'keys-env.cjs')
bad=0
for t in "$@"; do
  log="$LOGS/$(echo "$t" | tr '/' '_').log"; start=$(date +%s)
  timeout 300 node "$t" > "$log" 2>&1; code=$?
  known=$(grep -qxF "$t" tools/known-failing.txt 2>/dev/null && echo " (known)")
  if [ $code = 0 ]; then r=ok; else r="FAILED$known"; [ -z "$known" ] && bad=$((bad+1)); fi
  echo "$r $(( $(date +%s) - start ))s $t $( [ $code = 0 ] || grep -m1 '^FAIL\|^CRASH' "$log" | cut -c1-120)"
done
echo "$bad new failure(s)"; [ $bad = 0 ]
