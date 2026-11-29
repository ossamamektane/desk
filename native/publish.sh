#!/bin/bash
# Puts the files in release/ into the release "apps" (the workflow makes it first), in place of the ones before.
# A file under an old name (the app was renamed) goes once the same kind under the new name is there.
# Run by the workflow, with gh (GitHub's command line, on all its computers): bash native/publish.sh
set -euo pipefail
cd "$(dirname "$0")/.."
FILE="$(bash native/name.sh | tail -1)"
gh release upload apps release/* --clobber
ALL="$(gh release view apps --json assets --jq '.assets[].name')"
for f in release/*; do
  NEW="${f#release/}"; KIND="${NEW#"$FILE"}"
  for OLD in $ALL; do
    case "$OLD" in "$NEW") ;; *"$KIND") gh release delete-asset apps "$OLD" --yes ;; esac
  done
done
echo "Published: $(cd release && echo *)"
