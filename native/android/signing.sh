#!/bin/bash
# The Android app's signing key, for the Apps workflow (with gh, on GitHub's computers): bash native/android/signing.sh
# Never replace an existing key: a different key prevents updates, and uninstalling the old app can delete its data.
# The key, in this order: the checkout's; the one kept in the release (android.keystore); the one in the
# repository's history that matches the released APK. A copy of Desk (a fork) with no APK yet is a new app (its own
# ID, io.github.OWNER.desk): it takes the newest key in its history, else a new one, kept in its release so every
# later build signs the same. Kept here, not in the workflow, so a change reaches copies by Update (a workflow can't
# change workflows).
set -euo pipefail
cd "$(dirname "$0")/../.."
KEY=native/android/release.keystore
if [ -f "$KEY" ]; then exit 0; fi
sha() { keytool -list -v -keystore "$1" -storepass desk-android -alias desk 2>/dev/null | sed -n 's/.*SHA256: //p' | head -1 || true; }
mkdir -p /tmp/previous-apk /tmp/kept
EXPECTED=""
if gh release download apps --pattern '*.apk' --dir /tmp/previous-apk 2>/dev/null; then
  APK=$(find /tmp/previous-apk -name '*.apk' -type f -print -quit)
  EXPECTED=$(keytool -printcert -jarfile "$APK" | sed -n 's/.*SHA256: //p' | head -1)
  if [ -z "$EXPECTED" ]; then echo "::error::Could not verify the existing APK signing certificate."; exit 1; fi
fi
if gh release download apps --pattern 'android.keystore' --dir /tmp/kept 2>/dev/null && [ -f /tmp/kept/android.keystore ]; then
  if [ -z "$EXPECTED" ] || [ "$(sha /tmp/kept/android.keystore)" = "$EXPECTED" ]; then cp /tmp/kept/android.keystore "$KEY"; echo "Using the key kept in the release."; exit 0; fi
fi
while IFS= read -r revision; do
  if git show "$revision:$KEY" > "$KEY" 2>/dev/null; then
    actual=$(sha "$KEY")
    if [ -n "$actual" ] && { [ -z "$EXPECTED" ] || [ "$actual" = "$EXPECTED" ]; }; then echo "Recovered the signing key from the repository's history."; exit 0; fi
  fi
done < <(git log --all --format=%H -- "$KEY")
rm -f "$KEY"
if [ -n "$EXPECTED" ]; then echo "::error::No matching Android signing key was found; the previous APK remains available."; exit 1; fi
keytool -genkeypair -keystore "$KEY" -storepass desk-android -keypass desk-android -alias desk -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Desk" >/dev/null
cp "$KEY" /tmp/android.keystore; gh release upload apps /tmp/android.keystore --clobber
echo "A new app: made its signing key and kept it in the release."
