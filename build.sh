#!/usr/bin/env bash
# Builds the release packages into dist/. Files sit at the root of each zip,
# so unzipping gives one folder the browser can load directly, e.g.
#   CountryFilterForX-chrome.zip -> CountryFilterForX-chrome/manifest.json
# (A nested folder made Windows users pick the wrong folder in Load unpacked.)
#   CountryFilterForX-chrome.zip   Chrome, Edge, Brave, Opera, Vivaldi (unzip, then Load unpacked)
#   CountryFilterForX-firefox.zip  Firefox (Firefox manifest)
set -euo pipefail
cd "$(dirname "$0")"
FILES="content.js content.css page.js regions.js popup.html popup.js list.html list.js ui.css icons"
# GPLv3 notices that must travel with every package: the license, plus the
# README's original copyright line and "modified fork" notice (GPLv3 §4, §5a).
NOTICES="LICENSE README.md"
OUT="$PWD/dist"; TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"
rm -f "$OUT"/CountryFilterForX*.zip

# Zips one package using the given manifest, with every file at the zip's root.
pack() {
  local name=$1 manifest=$2 dir="$TMP/$1"
  mkdir "$dir"
  cp -r $FILES $NOTICES "$dir/"
  cp "$manifest" "$dir/manifest.json"
  (cd "$dir" && zip -qr -X "$OUT/$name.zip" . -x '*.DS_Store')
}

pack CountryFilterForX-chrome manifest.json
pack CountryFilterForX-firefox manifest.firefox.json
ls -l "$OUT"
