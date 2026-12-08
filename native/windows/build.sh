#!/bin/bash
# Builds the Windows app, release/FILE.exe, on GitHub's Windows computers (Git Bash, with the .NET SDK and Python
# with Pillow): bash native/windows/build.sh. What it shows is the site, OWNER.github.io/REPO/ (from the repository's
# name, like the Mac and iPhone apps), so it never needs building again for a site change.
set -euo pipefail
cd "$(dirname "$0")"
NAMES="$(bash ../name.sh)"; NAME="$(sed -n 1p <<< "$NAMES")"; FILE="$(sed -n 2p <<< "$NAMES")"
REPO="${GITHUB_REPOSITORY:-$(git config --get remote.origin.url 2>/dev/null | sed -E 's#^.*github\.com[:/]##; s#\.git$##' || true)}"
OWNER="$(printf '%s' "${REPO%%/*}" | tr '[:upper:]' '[:lower:]')"; REPO_NAME="${REPO#*/}"
if [ -z "$OWNER" ] || [ -z "$REPO_NAME" ] || [ "$REPO_NAME" = "$REPO" ]; then echo "Can't tell the site's address: GITHUB_REPOSITORY=OWNER/NAME bash native/windows/build.sh" >&2; exit 1; fi
if [ "$(printf '%s' "$REPO_NAME" | tr '[:upper:]' '[:lower:]')" = "$OWNER.github.io" ]; then SITE="https://$OWNER.github.io/"; else SITE="https://$OWNER.github.io/$REPO_NAME/"; fi
printf '%s' "$SITE" > site.txt; printf '%s' "$NAME" > name.txt
if [ -f ../icon.txt ]; then ICON=../icon.txt; else ICON=../../icon.png; fi
python3 ../make_icons.py "$ICON" windows
BUILD="${GITHUB_RUN_NUMBER:-0}"
echo "$NAME ($FILE.exe), build $BUILD, site $SITE"
dotnet build Desk.csproj -c Release -nologo -p:AppName="$NAME" -p:Build="$BUILD"
mkdir -p ../../release
cp bin/Release/net48/Desk.exe "../../release/$FILE.exe"
