#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
mkdir -p "$stage/clip" "$stage/assets/fonts" "$stage/assets/vendor"
cp engine/*.* "$stage/"
cp clip/*.js clip/*.css clip/*.html clip/*.svg clip/*.jpg clip/*.mp4 clip/*.m4a "$stage/clip/"
cp -R clip/letter "$stage/clip/"
cp assets/fonts.css "$stage/assets/"
cp assets/fonts/{dm-sans,ibm-plex-mono,space-grotesk}.* "$stage/assets/fonts/"
cp assets/vendor/media.js assets/vendor/aac.js assets/vendor/media.LICENSE.txt "$stage/assets/vendor/"
cp -R assets/vendor/pdf "$stage/assets/vendor/"
(cd "$stage" && zip -X -q -r package.zip .)
mv "$stage/package.zip" clip/engine.zip
