#!/bin/bash
# Prints the app's name ("name" in the top manifest.json), then its file name: plain lowercase letters, digits and
# dashes ("My Desk" -> my-desk, "Büro" -> buro). build.sh and the workflow both use it, so files are named one way.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 - <<'PY'
import json, re, sys, unicodedata
name = str(json.load(open("manifest.json", encoding="utf-8")).get("name") or "").strip()
if not name: sys.exit("manifest.json needs a \"name\".")
plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
print(name)
print(re.sub(r"[^a-z0-9]+", "-", plain).strip("-") or "app")
PY
