#!/bin/bash
# Builds Consigliere for Mac and for iPhone/iPad (on a Mac with Xcode; GitHub's workflow runs it).
# Makes consigliere-mac.zip and consigliere-ios.ipa at the top of the repo. Run from anywhere: native/build.sh
set -euo pipefail
cd "$(dirname "$0")"
TOP="$(cd .. && pwd)"

# Icons from the top icon.png
python3 -m venv /tmp/py
/tmp/py/bin/pip install --quiet pillow
/tmp/py/bin/python make_icons.py "$TOP/icon.png"

# The site copy inside the apps: the shell and every app folder (no tests, notes or workers)
rm -rf web && mkdir -p web
cp "$TOP/index.html" "$TOP/shell.js" "$TOP/apps.js" "$TOP/manifest.json" "$TOP/icon.png" web/
rsync -a --exclude tests --exclude '*.md' --exclude worker.js --exclude sw.js "$TOP/apps" web/
cp Shared/bridge.js web/

# Xcode project
command -v xcodegen >/dev/null || brew install xcodegen
xcodegen generate

# Mac
xcodebuild -project Consigliere.xcodeproj -target Consigliere-Mac -configuration Release SYMROOT="$PWD/build" ARCHS="arm64 x86_64" ONLY_ACTIVE_ARCH=NO CODE_SIGN_IDENTITY="-" CODE_SIGNING_REQUIRED=NO build
codesign --force --deep --sign - build/Release/Consigliere.app
rm -f "$TOP/consigliere-mac.zip"
ditto -c -k --keepParent build/Release/Consigliere.app "$TOP/consigliere-mac.zip"

# iPhone and iPad (unsigned: AltStore signs it)
xcodebuild -project Consigliere.xcodeproj -target Consigliere-iOS -configuration Release -sdk iphoneos SYMROOT="$PWD/build" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
rm -rf Payload && mkdir -p Payload
cp -R build/Release-iphoneos/Consigliere.app Payload/
rm -f "$TOP/consigliere-ios.ipa"
zip -qry "$TOP/consigliere-ios.ipa" Payload
echo "Built: consigliere-mac.zip, consigliere-ios.ipa"
