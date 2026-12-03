#!/bin/bash
# Builds the Mac app and the iPhone/iPad app, on a Mac with Xcode (GitHub's workflow runs it on its Macs).
# Nothing is typed here; it's all read from the repository:
#   name          "name" in the top manifest.json (the files are named after it, in lowercase)
#   site address  from the repository's name: GitHub's workflow gives it, else git's remote "origin"
#   version       the workflow's run number, so each build installs over the one before
#   icons         from native/icon.txt (Desk's icon as text), else the top icon.png
# Makes release/NAME-mac.zip and release/NAME-ios.ipa at the top of the repo. Run from anywhere: bash native/build.sh
set -euo pipefail
cd "$(dirname "$0")"
TOP="$(cd .. && pwd)"

NAMES="$(bash name.sh)"
NAME="$(sed -n 1p <<< "$NAMES")"; FILE="$(sed -n 2p <<< "$NAMES")"
BUILD="${GITHUB_RUN_NUMBER:-1}"

# The site's address: OWNER.github.io/REPO/ (or OWNER.github.io/ for the repository named OWNER.github.io)
REPO="${GITHUB_REPOSITORY:-$(git -C "$TOP" config --get remote.origin.url 2>/dev/null | sed -E 's#^.*github\.com[:/]##; s#\.git$##' || true)}"
OWNER="$(printf '%s' "${REPO%%/*}" | tr '[:upper:]' '[:lower:]')"
REPO_NAME="${REPO#*/}"
if [ -z "$OWNER" ] || [ -z "$REPO_NAME" ] || [ "$REPO_NAME" = "$REPO" ]; then
  echo "Can't tell the site's address. Run it in the repository's folder, or: GITHUB_REPOSITORY=OWNER/NAME bash native/build.sh" >&2
  exit 1
fi
if [ "$(printf '%s' "$REPO_NAME" | tr '[:upper:]' '[:lower:]')" = "$OWNER.github.io" ]; then SITE="https://$OWNER.github.io/"; else SITE="https://$OWNER.github.io/$REPO_NAME/"; fi
printf '// Written by build.sh (from the repository'"'"'s name): where the site is.\nlet SITE = "%s"\n' "$SITE" > Shared/Site.swift
echo "$NAME ($FILE), build $BUILD, site $SITE"

# Icons from icon.txt, else the top icon.png. From icon.txt the top icon.png is drawn first, so the site copy inside
# the apps has it too.
python3 -m venv /tmp/py
/tmp/py/bin/pip install --quiet pillow
ICON="$TOP/icon.png"
if [ -f icon.txt ]; then ICON=icon.txt; /tmp/py/bin/python make_icons.py icon.txt picture; fi
/tmp/py/bin/python make_icons.py "$ICON" apple

# The site copy inside the apps: the top files and every app folder (no tests, notes, workers or build ledger)
rm -rf web && mkdir -p web
find "$TOP" -maxdepth 1 -type f \( -name '*.html' -o -name '*.js' -o -name '*.json' -o -name '*.png' \) \
  ! -name versions.json ! -name worker.js ! -name sw.js -exec cp {} web/ \;
rsync -a --exclude tests --exclude '*.md' --exclude worker.js --exclude sw.js "$TOP/apps" web/
cp Shared/bridge.js web/

# Xcode project, and what every build gets
command -v xcodegen >/dev/null || brew install xcodegen
xcodegen generate
SETTINGS=(APP_NAME="$NAME" SITE_OWNER="$OWNER" MARKETING_VERSION="1.$BUILD" CURRENT_PROJECT_VERSION="$BUILD")
rm -rf build Payload
mkdir -p "$TOP/release"

# Mac
xcodebuild -project Desk.xcodeproj -target Desk-Mac -configuration Release SYMROOT="$PWD/build" ARCHS="arm64 x86_64" ONLY_ACTIVE_ARCH=NO CODE_SIGN_IDENTITY="-" CODE_SIGNING_REQUIRED=NO "${SETTINGS[@]}" build
codesign --force --deep --sign - "build/Release/$NAME.app"
rm -f "$TOP/release/$FILE-mac.zip"
ditto -c -k --keepParent "build/Release/$NAME.app" "$TOP/release/$FILE-mac.zip"

# iPhone and iPad (unsigned: AltStore signs it)
xcodebuild -project Desk.xcodeproj -target Desk-iOS -configuration Release -sdk iphoneos SYMROOT="$PWD/build" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" "${SETTINGS[@]}" build
mkdir -p Payload
cp -R "build/Release-iphoneos/$NAME.app" Payload/
rm -f "$TOP/release/$FILE-ios.ipa"
zip -qry "$TOP/release/$FILE-ios.ipa" Payload
echo "Built: release/$FILE-mac.zip, release/$FILE-ios.ipa"
